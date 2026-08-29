import { spawn } from 'node:child_process'

type Command = 'app' | 'build' | 'database' | 'deploy' | 'preview'

const command = (process.argv[2] || 'deploy') as Command
const cloudflareEnvironment = process.env.CLOUDFLARE_ENV?.trim() || 'production'
const usesTopLevelWranglerConfig = cloudflareEnvironment === 'production'

if (!['app', 'build', 'database', 'deploy', 'preview'].includes(command)) {
  console.error(`Unknown deployment command: ${command}`)
  process.exit(2)
}

function executable(name: string): string {
  return process.platform === 'win32' ? `${name}.cmd` : name
}

function commandEnvironment(localOnly: boolean, options?: { disableSchemaPush?: boolean }): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
  }

  // The top-level Wrangler config is production. Only pass CLOUDFLARE_ENV
  // when a named environment is requested; passing --env production would
  // require a separate [env.production] block that this project does not use.
  if (usesTopLevelWranglerConfig) delete environment.CLOUDFLARE_ENV
  else environment.CLOUDFLARE_ENV = cloudflareEnvironment

  if (localOnly) {
    environment.CLOUDFLARE_LOCAL_ONLY = 'true'
    environment.CLOUDFLARE_LOCAL_PERSIST_PATH =
      process.env.CLOUDFLARE_LOCAL_PERSIST_PATH ||
      `.wrangler/deploy-preflight/${cloudflareEnvironment}`
  } else {
    // A local-only flag inherited from a developer shell must never make a
    // deploy or remote migration silently target local bindings.
    delete environment.CLOUDFLARE_LOCAL_ONLY
    delete environment.CLOUDFLARE_LOCAL_PERSIST_PATH
  }

  if (options?.disableSchemaPush) {
    // The production build may initialize Payload against remote bindings.
    // Never let build-time adapter setup push a schema before the explicit
    // migration step below.
    environment.PAYLOAD_DB_PUSH = 'false'
  }

  return environment
}

function namedEnvironmentArgs(): string[] {
  return usesTopLevelWranglerConfig ? [] : ['--env', cloudflareEnvironment]
}

function run(program: string, args: string[], environment: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable(program), args, {
      cwd: process.cwd(),
      env: environment,
      stdio: 'inherit',
      shell: false,
    })

    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) return resolve()
      reject(new Error(`${program} ${args.join(' ')} failed (${signal || `exit ${code ?? 'unknown'}`})`))
    })
  })
}

async function buildOpenNext(localOnly: boolean): Promise<void> {
  console.log(
    `Building OpenNext with ${localOnly ? 'local' : 'production'} bindings before ${cloudflareEnvironment} changes…`,
  )
  await run(
    'pnpm',
    ['exec', 'opennextjs-cloudflare', 'build', ...namedEnvironmentArgs()],
    commandEnvironment(localOnly, { disableSchemaPush: !localOnly }),
  )
}

async function runPreflight(): Promise<void> {
  // This must complete before deploy:database. In particular, a failed app
  // build or test must not leave the remote D1 migration half-applied.
  // Build the deployable artifact with production runtime bindings, but with
  // schema push disabled. This avoids baking local-only mode into the Worker
  // while still proving the exact bundle that will be deployed.
  await buildOpenNext(false)
  console.log('Running lint before the remote migration…')
  await run('pnpm', ['run', 'lint'], commandEnvironment(true))
  console.log('Running integration tests before the remote migration…')
  await run('pnpm', ['run', 'test:int'], commandEnvironment(true))
}

async function migrateRemoteDatabase(): Promise<void> {
  console.log(`Applying Payload migrations to remote D1 (${cloudflareEnvironment})…`)
  const baseEnvironment = commandEnvironment(false)
  const environment: NodeJS.ProcessEnv = {
    ...baseEnvironment,
    NODE_ENV: 'production',
    PAYLOAD_SECRET: baseEnvironment.PAYLOAD_SECRET || 'ignore',
  }

  await run('pnpm', ['exec', 'payload', 'migrate'], environment)
  await run(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'D1',
      '--command',
      'PRAGMA optimize',
      ...namedEnvironmentArgs(),
      '--remote',
    ],
    environment,
  )
}

async function deployWorker(): Promise<void> {
  console.log(`Deploying the verified OpenNext bundle to ${cloudflareEnvironment}…`)
  await run(
    'pnpm',
    ['exec', 'opennextjs-cloudflare', 'deploy', ...namedEnvironmentArgs()],
    commandEnvironment(false),
  )
}

async function main(): Promise<void> {
  switch (command) {
    case 'build':
      await buildOpenNext(true)
      break
    case 'preview':
      await buildOpenNext(true)
      await run(
        'pnpm',
        ['exec', 'opennextjs-cloudflare', 'preview', ...namedEnvironmentArgs()],
        commandEnvironment(true),
      )
      break
    case 'app':
      await buildOpenNext(false)
      await deployWorker()
      break
    case 'database':
      await runPreflight()
      await migrateRemoteDatabase()
      break
    case 'deploy':
      await runPreflight()
      await migrateRemoteDatabase()
      await deployWorker()
      break
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})

import 'dotenv/config'

import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { testUser } from './test-user.js'

const [action, suffix, ...ids] = process.argv.slice(2)
const marker = 'E2E_FIXTURES='

const payload = await getPayload({ config })

if (action === 'setup') {
  if (!suffix) throw new Error('Fixture setup requires a unique suffix')

  await payload.delete({
    collection: 'projects',
    where: { slug: { equals: `admin-acceptance-project-${suffix}` } },
  })
  await payload.delete({
    collection: 'categories',
    where: { slug: { equals: `admin-acceptance-category-${suffix}` } },
  })
  await payload.delete({
    collection: 'users',
    where: { email: { equals: testUser.email } },
  })
  await payload.create({ collection: 'users', data: testUser })

  const category = await payload.create({
    collection: 'categories',
    data: {
      name: 'Admin acceptance category',
      slug: `admin-acceptance-category-${suffix}`,
    },
  })
  const project = await payload.create({
    collection: 'projects',
    data: {
      title: 'Admin acceptance project',
      slug: `admin-acceptance-project-${suffix}`,
      status: 'draft',
      categories: [category.id],
      showOnHomepage: false,
    },
  })

  console.log(`${marker}${JSON.stringify({ categoryId: category.id, projectId: project.id })}`)
  process.exit(0)
}

if (action === 'cleanup') {
  for (const value of ids) {
    const [collection, id] = value.split(':', 2)
    if (!id || (collection !== 'projects' && collection !== 'categories')) continue
    await payload.delete({ collection, id })
  }
  await payload.delete({
    collection: 'users',
    where: { email: { equals: testUser.email } },
  })
  process.exit(0)
}

throw new Error(`Unknown fixture action: ${action ?? '(missing)'}`)

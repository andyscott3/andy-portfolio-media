export function splitIntoBalancedColumns<T>(items: readonly T[], columnCount: number): T[][] {
  const count = Math.max(1, Math.min(Math.round(columnCount), items.length || 1))
  const baseSize = Math.floor(items.length / count)
  const remainder = items.length % count
  const columns: T[][] = []
  let offset = 0

  for (let columnIndex = 0; columnIndex < count; columnIndex += 1) {
    const size = baseSize + (columnIndex < remainder ? 1 : 0)
    columns.push(items.slice(offset, offset + size))
    offset += size
  }

  return columns
}

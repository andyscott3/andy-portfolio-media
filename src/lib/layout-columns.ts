export function splitIntoBalancedColumns<T>(
  items: readonly T[],
  columnCount: number,
  getWeight?: (item: T, index: number) => number,
): T[][] {
  const count = Math.max(1, Math.min(Math.round(columnCount), items.length || 1))

  if (getWeight) {
    const columns = Array.from({ length: count }, () => [] as T[])
    const columnWeights = Array.from({ length: count }, () => 0)

    items.forEach((item, index) => {
      let shortestColumn = 0
      for (let columnIndex = 1; columnIndex < count; columnIndex += 1) {
        if (columnWeights[columnIndex] < columnWeights[shortestColumn]) {
          shortestColumn = columnIndex
        }
      }

      const rawWeight = getWeight(item, index)
      const weight = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 1
      columns[shortestColumn].push(item)
      columnWeights[shortestColumn] += weight
    })

    return columns
  }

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

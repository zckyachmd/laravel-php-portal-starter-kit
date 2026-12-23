export function exportMenuState(
  filterCount: number,
  rowCount: number | null,
  pending = false,
) {
  return {
    stats: [
      { label: 'Applied filters', value: String(filterCount) },
      {
        label: 'Matching rows',
        value: rowCount === null ? 'Checking…' : String(rowCount),
      },
    ],
    canRequest: !pending && rowCount !== null && rowCount > 0,
  }
}

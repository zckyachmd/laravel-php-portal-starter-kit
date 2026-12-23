export function mergeFiles(
  existing: readonly File[],
  chosen: readonly File[],
  multiple: boolean,
): File[] {
  if (!chosen.length) return [...existing]
  if (!multiple) return chosen.slice(0, 1)
  const files = new Map<string, File>()
  for (const file of [...existing, ...chosen]) {
    const key = JSON.stringify([
      file.name,
      file.size,
      file.lastModified,
      file.type,
    ])
    if (!files.has(key)) files.set(key, file)
  }
  return [...files.values()]
}

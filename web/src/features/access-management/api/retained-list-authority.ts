/** Only the one validated filter/pagination object may differ. Account,
 * transport, exact team, authorization revision and every other primitive
 * namespace component must be identical before old rows can remain read-only. */
export function sameRetainedListAuthority(
  previous: readonly unknown[] | undefined,
  next: readonly unknown[],
  filterIndex: number,
): boolean {
  return (
    !!previous &&
    previous.length === next.length &&
    filterIndex >= 0 &&
    filterIndex < next.length &&
    next.every(
      (item, index) =>
        index === filterIndex ||
        (((typeof item === 'string' && item !== '') || item === null) &&
          Object.is(item, previous[index])),
    )
  )
}

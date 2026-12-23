export function tablePaginationInfo(
  page: number,
  pageSize: number,
  total: number,
) {
  return {
    first: Math.min((page - 1) * pageSize + 1, total),
    last: Math.min(page * pageSize, total),
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  }
}

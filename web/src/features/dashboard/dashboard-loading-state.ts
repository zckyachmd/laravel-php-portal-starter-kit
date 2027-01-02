export function projectedDashboardMetricCount(capabilities: readonly string[]) {
  return (
    (capabilities.includes('users.view') ? 2 : 0) +
    (capabilities.includes('teams.view') ? 1 : 0)
  )
}

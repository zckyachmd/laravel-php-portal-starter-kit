import type { HelpTopic, SessionState } from './api/session-state.ts'
import { canViewTeamRoles } from '../access-management/route-state.ts'

export type GuideAudience = {
  state: SessionState
  capabilities: readonly string[]
  teamsEnabled: boolean
  mailDeliveryAvailable?: boolean
  addons?: {
    announcementsRead: boolean
    announcementsManage: boolean
    announcementsTeamAdmin: boolean
    announcementsSettings: boolean
    chatRead: boolean
    chatSettings: boolean
  }
}

export const commonGuideTopics = [
  'navigation',
  'keyboard-shortcuts',
  'install',
  'access',
  'profile',
  'preferences',
  'security',
  'notifications',
] as const satisfies readonly HelpTopic[]

/** Articles follow the same global read permissions as the navigation.
 * Team workspace membership never implies access to App Console management. */
export function visibleGuideTopics(audience: GuideAudience): HelpTopic[] {
  if (audience.state !== 'authenticated' && audience.state !== 'team_workspace')
    return []
  const topics: HelpTopic[] = [...commonGuideTopics]
  if (audience.state === 'team_workspace' || audience.teamsEnabled)
    topics.push('workspace')
  const addons = audience.addons
  if (
    addons?.announcementsRead ||
    (audience.state === 'authenticated' && addons?.announcementsManage) ||
    (audience.state === 'authenticated' && addons?.announcementsSettings)
  )
    topics.push('announcements')
  if (
    addons?.chatRead ||
    (audience.state === 'authenticated' && addons?.chatSettings)
  )
    topics.push('chat')
  if (audience.state === 'team_workspace') return topics
  const caps = new Set(audience.capabilities)
  if (caps.has('users.view')) topics.push('users')
  if (audience.teamsEnabled && caps.has('teams.view')) topics.push('teams')
  if (
    caps.has('roles.view') ||
    (audience.teamsEnabled && canViewTeamRoles(audience.capabilities))
  )
    topics.push('roles')
  if (caps.has('modules.view')) topics.push('modules')
  if (caps.has('activity.view') || caps.has('audit.view')) topics.push('logs')
  if (caps.has('analytics.view')) topics.push('analytics')
  if (audience.mailDeliveryAvailable && caps.has('mail-delivery.view'))
    topics.push('email-delivery')
  if (caps.has('settings.application.view')) topics.push('application-settings')
  if (caps.has('settings.authentication.view'))
    topics.push('authentication-settings')
  if (caps.has('settings.access.view')) topics.push('access-settings')
  if (caps.has('settings.operations.view')) topics.push('operations-settings')
  return topics
}

export function matchesGuideTopic(
  topic: {
    title: string
    description: string
    location?: string
    steps: readonly { title: string; description: string }[]
  },
  query: string,
) {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const text = [
    topic.title,
    topic.description,
    topic.location ?? '',
    ...topic.steps.flatMap((step) => [step.title, step.description]),
  ]
    .join(' ')
    .toLocaleLowerCase()
  return tokens.every((token) => text.includes(token))
}

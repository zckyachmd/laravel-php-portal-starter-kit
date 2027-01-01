import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { useTeamMemberEditor } from './use-team-member-editor'

export function TeamMemberFlow(
  props: Parameters<typeof useTeamMemberEditor>[0],
) {
  const { review, action } = useTeamMemberEditor(props)
  return review ?? <AccessActionDialog {...action} />
}

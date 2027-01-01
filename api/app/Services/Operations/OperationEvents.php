<?php

namespace App\Services\Operations;

use Illuminate\Support\Facades\DB;

/** Stable allowlist. Unknown historical events are not silently exposed as raw logs. */
final class OperationEvents
{
    /** @var array<string,array<string,array{string,string,bool,bool}>> */
    public const EVENTS = [
        'role' => [
            'role_created' => ['Role created', 'succeeded', true, true],
            'role_updated' => ['Role updated', 'succeeded', true, true],
            'role_archived' => ['Role archived', 'succeeded', true, true],
            'role_restored' => ['Role restored', 'succeeded', true, true],
            'role_assigned' => ['Role assigned', 'succeeded', true, true],
            'role_removed' => ['Role removed', 'succeeded', true, true],
            'system_role_designated' => ['Protected role designated', 'succeeded', true, true],
            'system_role_reconciled' => ['Protected role reconciled', 'succeeded', true, true],
            'system_role_addon_permissions_updated' => ['Protected add-on permissions updated', 'succeeded', true, true],
            'system_role_mail_permissions_granted' => ['Protected Email Delivery permissions granted', 'succeeded', true, true],
            'system_role_core_permissions_granted' => ['Protected core permissions granted', 'succeeded', true, true],
        ],
        'user' => [
            'account_activated' => ['Account activated', 'succeeded', true, true],
            'account_deactivated' => ['Account deactivated', 'succeeded', true, true],
            'account_authenticator_reset' => ['Authenticator reset by administrator', 'succeeded', true, true],
            'account_passkeys_removed' => ['Passkeys removed by administrator', 'succeeded', true, true],
            'account_sessions_revoked' => ['Sessions revoked', 'succeeded', true, true],
        ],
        'account' => [
            'passkey_alternative_enabled' => ['Passkey sign-in purpose changed', 'succeeded', true, true],
            'sessions_revoked_others' => ['Other sessions ended', 'succeeded', true, true],
            'recovery_codes_viewed' => ['Recovery codes viewed', 'succeeded', false, true],
        ],
        'team' => [
            'join_code.issued' => ['Join code created', 'succeeded', true, true],
            'join_code.rotated' => ['Join code rotated', 'succeeded', true, true],
            'join_code.revoked' => ['Join code revoked', 'cancelled', true, true],
            'join_code.redeemed' => ['Joined by code', 'succeeded', true, true],
            // Team granular lifecycle history retains the revision; the matching
            // admission event is the only global/Workspace log projection.
            'access_request_approved' => ['Access request membership assigned', 'succeeded', false, false],
            'invitation_accepted' => ['Invitation membership assigned', 'succeeded', false, false],
            'team.created' => ['Team created', 'succeeded', true, true],
            'team.updated' => ['Team updated', 'succeeded', true, true],
            'team.archived' => ['Team archived', 'succeeded', true, true],
            'team.restored' => ['Team restored', 'succeeded', true, true],
            'member.assigned' => ['Member assigned', 'succeeded', true, true],
            'member.updated' => ['Membership updated', 'succeeded', true, true],
            'member.removed' => ['Member removed', 'succeeded', true, true],
            'role.created' => ['Team role created', 'succeeded', true, true],
            'role.updated' => ['Team role updated', 'succeeded', true, true],
            'role.archived' => ['Team role archived', 'succeeded', true, true],
            'role.restored' => ['Team role restored', 'succeeded', true, true],
            'member.reset_email_queued' => ['Member reset email queued', 'queued', true, true],
            'member.reset_email_sent' => ['Member reset email sent', 'succeeded', true, true],
        ],
        'invitation' => [
            'issued' => ['Invitation issued', 'succeeded', true, true],
            'issued_workspace' => ['Invitation issued', 'succeeded', true, true],
            'rotated' => ['Invitation replaced', 'succeeded', true, true],
            'rotated_workspace' => ['Invitation replaced', 'succeeded', true, true],
            'account_created' => ['Invited account created', 'succeeded', true, true],
            'delivery_started' => ['Invitation delivery', 'queued', true, false],
            'delivery_sent' => ['Invitation delivered', 'succeeded', true, false],
            'delivery_failed' => ['Invitation delivery', 'failed', true, false],
            'accepted' => ['Invitation accepted', 'succeeded', true, true],
            'declined' => ['Invitation declined', 'cancelled', true, true],
            'revoked' => ['Invitation revoked', 'cancelled', true, true],
            'invalidated' => ['Invitation invalidated', 'cancelled', true, true],
            'superseded' => ['Invitation superseded', 'cancelled', true, true],
        ],
        'request' => [
            'submitted' => ['Access request submitted', 'succeeded', true, true],
            'approved' => ['Access request approved', 'succeeded', true, true],
            'rejected' => ['Access request rejected', 'cancelled', true, true],
            'cancelled' => ['Access request cancelled', 'cancelled', true, true],
            'superseded' => ['Access request superseded', 'cancelled', true, true],
        ],
        'default_access' => [
            'granted_approved_default' => ['Default registration access assigned', 'succeeded', true, true],
            'skipped_stale_policy' => ['Default registration access skipped (stale policy)', 'cancelled', true, true],
            'skipped_existing_access' => ['Default registration access skipped (existing access)', 'cancelled', true, true],
        ],
        'news' => [
            'draft.created' => ['Announcement draft created', 'succeeded', true, true],
            'draft.updated' => ['Announcement updated', 'succeeded', true, true],
            'published' => ['Announcement published', 'succeeded', true, true],
            'archived' => ['Announcement archived', 'succeeded', true, true],
        ],
        'settings_runtime' => ['updated' => ['Runtime policy updated', 'succeeded', true, true]],
        'settings_auth' => ['updated' => ['Authentication policy updated', 'succeeded', true, true]],
        'settings_access' => ['updated' => ['Access policy updated', 'succeeded', true, true]],
        'settings_mfa' => ['updated' => ['MFA rules updated', 'succeeded', true, true]],
        'settings_app' => ['updated' => ['Application settings updated', 'succeeded', true, true]],
        'navigation' => ['updated' => ['Navigation updated', 'succeeded', true, true]],
        'catalog' => ['updated' => ['Navigation catalogue updated', 'succeeded', true, true]],
        'directory_export' => ['users.exported' => ['Directory export ready', 'succeeded', true, true], 'invitations.exported' => ['Invitation export ready', 'succeeded', true, true]],
        'operations_export' => [
            'queued' => ['Log export requested', 'queued', true, false],
            'ready' => ['Log export ready', 'succeeded', true, true],
            'failed' => ['Log export failed', 'failed', true, false],
            'downloaded' => ['Log export downloaded', 'succeeded', false, true],
        ],
    ];

    public const MODULES = ['users' => 'Users', 'teams' => 'Teams', 'roles' => 'Roles', 'modules' => 'Modules', 'settings' => 'Settings', 'account' => 'Account', 'authentication' => 'Authentication', 'logs' => 'Logs', 'analytics' => 'Analytics', 'news' => 'Announcements'];

    /** @return list<string> */
    public static function codes(string $source, string $projection): array
    {
        return array_keys(array_filter(self::EVENTS[$source], fn (array $event): bool => $event[$projection === 'audit' ? 3 : 2]));
    }

    /** @return list<array{key:string,label:string}> */
    public static function actions(string $projection): array
    {
        $result = [];
        foreach (self::EVENTS as $source => $events) {
            if ($source === 'news' && ! self::announcementHistory()) {
                continue;
            }
            foreach (self::codes($source, $projection) as $code) {
                $result[] = ['key' => $source.'.'.$code, 'label' => $events[$code][0]];
            }
        }

        return $result;
    }

    private static function announcementHistory(): bool
    {
        return DB::table('activity_log')->useWritePdo()->where('log_name', 'news')->exists();
    }

    /** @return list<array{key:string,label:string}> */
    public static function modules(): array
    {
        $result = [];
        foreach (self::MODULES as $key => $label) {
            if ($key === 'news' && ! self::announcementHistory()) {
                continue;
            }
            $result[] = ['key' => $key, 'label' => $label];
        }

        return $result;
    }
}

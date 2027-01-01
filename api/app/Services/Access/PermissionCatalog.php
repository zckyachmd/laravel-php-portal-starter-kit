<?php

namespace App\Services\Access;

use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use Illuminate\Validation\ValidationException;

final class PermissionCatalog
{
    /** Historical migration49 definitions; never effective or grantable at runtime. */
    public const RETIRED_GLOBAL = ['settings.catalog.view', 'settings.catalog.manage'];

    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function global(): array
    {
        $entries = [
            'admin.console.enter' => ['Enter Admin Console', 'Masuk Konsol Admin', 'workspace', []],
            'modules.view' => ['View modules', 'Lihat modul', 'modules', []],
            'modules.manage' => ['Manage navigation', 'Kelola navigasi', 'modules', ['modules.view']],
            'roles.view' => ['View roles', 'Lihat peran', 'roles', []],
            'roles.manage' => ['Manage role definitions', 'Kelola definisi peran', 'roles', ['roles.view']],
            'users.view' => ['View users', 'Lihat pengguna', 'users', []],
            'users.export' => ['Export user directory', 'Ekspor direktori pengguna', 'users', ['users.view']],
            'users.security.recover' => ['Recover user authentication factors', 'Pulihkan faktor autentikasi pengguna', 'users', ['users.view']],
            'users.manage' => ['Manage user accounts', 'Kelola akun pengguna', 'users', ['users.view']],
            'users.assign' => ['Manage role assignments', 'Kelola penetapan peran', 'users', ['users.view']],
            'users.invitations.manage' => ['Manage account invitations', 'Kelola undangan akun', 'users', ['users.view']],
            'users.invitations.provision' => ['Invite new accounts', 'Undang akun baru', 'users', ['users.invitations.manage']],
            'users.requests.manage' => ['Review application access requests', 'Tinjau permintaan akses aplikasi', 'users', ['users.view', 'users.assign']],
            'teams.view' => ['View teams', 'Lihat tim', 'teams', []],
            'teams.manage' => ['Manage teams', 'Kelola tim', 'teams', ['teams.view']],
            'teams.members.manage' => ['Manage team memberships', 'Kelola keanggotaan tim', 'teams', ['teams.view']],
            'teams.members.reset_email' => ['Request member password reset email', 'Minta email pengaturan ulang kata sandi anggota', 'teams', ['teams.view']],
            'teams.admins.manage' => ['Manage team administrators', 'Kelola administrator tim', 'teams', ['teams.view', 'teams.members.manage']],
            'teams.roles.manage' => ['Manage team role definitions', 'Kelola definisi peran tim', 'teams', ['teams.view']],
            'teams.join_codes.manage' => ['Manage team join codes', 'Kelola kode bergabung tim', 'teams', ['teams.view']],
            'teams.invitations.manage' => ['Manage team invitations', 'Kelola undangan tim', 'teams', ['teams.view']],
            'teams.requests.manage' => ['Review team access requests', 'Tinjau permintaan akses tim', 'teams', ['teams.view', 'teams.members.manage']],
            'teams.activity.view' => ['View team activity', 'Lihat aktivitas tim', 'teams', ['teams.view']],
            'teams.activity.detail' => ['View team activity details', 'Lihat detail aktivitas tim', 'teams', ['teams.activity.view']],
            'teams.audit.detail' => ['View team audit details', 'Lihat detail audit tim', 'teams', ['teams.audit.view']],
            'teams.audit.view' => ['View team audit', 'Lihat audit tim', 'teams', ['teams.view']],
            'activity.view' => ['View activity', 'Lihat aktivitas', 'operations', []],
            'activity.export' => ['Export activity', 'Ekspor aktivitas', 'operations', ['activity.view']],
            'audit.view' => ['View audit trail', 'Lihat jejak audit', 'operations', []],
            'audit.export' => ['Export audit trail', 'Ekspor jejak audit', 'operations', ['audit.view']],
            'analytics.view' => ['View analytics', 'Lihat analitik', 'operations', []],
            'settings.catalog.view' => ['View catalog', 'Lihat katalog', 'settings', []],
            'settings.catalog.manage' => ['Synchronize selected catalog definitions', 'Sinkronkan definisi katalog terpilih', 'settings', ['settings.catalog.view']],
            'settings.application.view' => ['View application settings', 'Lihat pengaturan aplikasi', 'settings', []],
            'settings.application.manage' => ['Manage application settings', 'Kelola pengaturan aplikasi', 'settings', ['settings.application.view']],
            'settings.authentication.view' => ['View authentication settings', 'Lihat pengaturan autentikasi', 'settings', []],
            'settings.authentication.manage' => ['Manage authentication settings', 'Kelola pengaturan autentikasi', 'settings', ['settings.authentication.view']],
            'settings.access.view' => ['View access settings', 'Lihat pengaturan akses', 'settings', []],
            'settings.operations.view' => ['View operations settings', 'Lihat pengaturan operasi', 'settings', []],
            'settings.operations.manage' => ['Manage operations settings', 'Kelola pengaturan operasi', 'settings', ['settings.operations.view']],
            'settings.access.manage' => ['Manage access settings', 'Kelola pengaturan akses', 'settings', ['settings.access.view']],
        ];
        $result = [];
        foreach ($entries as $key => [$en, $id, $group, $requires]) {
            $result[$key] = ['label_en' => $en, 'label_id' => $id, 'group' => $group, 'requires' => $requires];
        }

        return $result;
    }

    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function availableGlobal(): array
    {
        $teams = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace;

        return array_filter(self::global(), fn (string $key): bool => ! in_array($key, ['teams.members.reset_email', ...self::RETIRED_GLOBAL], true) && ($teams ? $key !== 'users.requests.manage' : ! str_starts_with($key, 'teams.')), ARRAY_FILTER_USE_KEY);
    }

    /** @return array<string,array{label_en:string,label_id:string,requires:list<string>,delegate:string}> */
    public static function team(): array
    {
        return [
            'team.join_codes.manage' => ['label_en' => 'Manage team join codes', 'label_id' => 'Kelola kode bergabung tim', 'requires' => [], 'delegate' => 'teams.join_codes.manage'],
            'team.members.view' => ['label_en' => 'View team members', 'label_id' => 'Lihat anggota tim', 'requires' => [], 'delegate' => 'teams.view'],
            'team.members.reset_email' => ['label_en' => 'Request member password reset email', 'label_id' => 'Minta email pengaturan ulang kata sandi anggota', 'requires' => ['team.members.view'], 'delegate' => 'teams.members.reset_email'],
            'team.activity.view' => ['label_en' => 'View team activity', 'label_id' => 'Lihat aktivitas tim', 'requires' => [], 'delegate' => 'teams.activity.view'],
            'team.activity.detail' => ['label_en' => 'View team activity details', 'label_id' => 'Lihat detail aktivitas tim', 'requires' => ['team.activity.view'], 'delegate' => 'teams.activity.detail'],
            'team.audit.detail' => ['label_en' => 'View team audit details', 'label_id' => 'Lihat detail audit tim', 'requires' => ['team.audit.view'], 'delegate' => 'teams.audit.detail'],
            'team.audit.view' => ['label_en' => 'View team audit', 'label_id' => 'Lihat audit tim', 'requires' => [], 'delegate' => 'teams.audit.view'],
            'team.activity.export' => ['label_en' => 'Export team activity', 'label_id' => 'Ekspor aktivitas tim', 'requires' => ['team.activity.view'], 'delegate' => 'activity.export'],
            'team.audit.export' => ['label_en' => 'Export team audit trail', 'label_id' => 'Ekspor jejak audit tim', 'requires' => ['team.audit.view'], 'delegate' => 'audit.export'],
            'team.analytics.view' => ['label_en' => 'View team analytics', 'label_id' => 'Lihat analitik tim', 'requires' => [], 'delegate' => 'analytics.view'],
        ];
    }

    /** @return array<string,array{label_en:string,label_id:string,requires:list<string>,delegate:string}> */
    public static function availableTeam(): array
    {
        return array_diff_key(self::team(), ['team.members.reset_email' => true]);
    }

    /** @param list<string> $keys */
    public static function assertDelegable(User $actor, array $keys, string $scope = 'global'): void
    {
        abort_unless($scope === 'global' && $actor->deactivated_at === null && $actor->hasVerifiedEmail(), 403);
        $definitions = RuntimePermissionCatalog::global();
        self::assertSelected($keys, $definitions);
        $granted = app(PortalSession::class)->grantedCapabilities($actor);
        abort_if(array_diff($keys, $granted) !== [] || array_filter($keys, fn (string $key): bool => ! RuntimePermissionCatalog::canDelegateGlobal($actor, $key)) !== [], 403, 'You cannot delegate these permissions.');
    }

    /** @param list<string> $keys */
    public static function assertTeamRolePermissions(User $actor, array $keys): void
    {
        abort_unless($actor->deactivated_at === null && $actor->hasVerifiedEmail() && app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace, 403);
        $definitions = RuntimePermissionCatalog::team();
        self::assertSelected($keys, $definitions);
        $granted = app(PortalSession::class)->grantedCapabilities($actor);
        abort_unless(in_array('teams.roles.manage', $granted, true) && in_array('teams.view', $granted, true), 403);
        $delegation = array_map(fn (string $key): string => $definitions[$key]['delegate'], $keys);
        abort_if(array_diff($delegation, $granted) !== [] || array_filter($keys, fn (string $key): bool => ! RuntimePermissionCatalog::canDelegateTeam($actor, $key)) !== [], 403, 'You cannot delegate these team permissions.');
    }

    /**
     * @param  list<string>  $keys
     * @param  array<string,array{requires:list<string>,...}>  $definitions
     */
    private static function assertSelected(array $keys, array $definitions): void
    {
        if (count($keys) > count($definitions) || count(array_unique($keys)) !== count($keys)) {
            throw ValidationException::withMessages(['permissions' => ['The selected permissions are invalid.']]);
        }
        foreach ($keys as $key) {
            $definition = $definitions[$key] ?? null;
            if ($definition === null || array_diff($definition['requires'], $keys) !== []) {
                throw ValidationException::withMessages(['permissions' => ['Select only registered permissions and their required dependencies.']]);
            }
        }
    }

    /** @return list<array{key:string,label_en:string,label_id:string,permissions:list<array{key:string,label_en:string,label_id:string,requires:list<string>,grantable:bool}>}> */
    public static function groups(User $actor): array
    {
        $labels = [
            'workspace' => ['Workspace', 'Ruang kerja'],
            'modules' => ['Modules', 'Modul'],
            'roles' => ['Roles', 'Peran'],
            'users' => ['Users', 'Pengguna'],
            'teams' => ['Teams', 'Tim'],
            'settings' => ['Settings', 'Pengaturan'],
            'operations' => ['Operations', 'Operasi'],
            'chat' => ['Chat', 'Chat'],
            'announcements' => ['Announcements', 'Pengumuman'],
        ];
        $capabilities = app(PortalSession::class)->grantedCapabilities($actor);
        $catalog = RuntimePermissionCatalog::global();
        $core = self::availableGlobal();
        $optional = array_intersect(array_keys(array_diff_key($catalog, $core)), $capabilities);
        $eligible = $optional === [] ? [] : AppAdminInvariant::eligibleConsolePermissions($actor);
        $groups = [];
        foreach ($catalog as $key => $definition) {
            $group = $definition['group'];
            $groups[$group] ??= ['key' => $group, 'label_en' => $labels[$group][0], 'label_id' => $labels[$group][1], 'permissions' => []];
            $required = [$key, ...$definition['requires']];
            $grantable = array_diff($required, $capabilities) === []
                && (isset($core[$key]) || array_diff($required, $eligible) === []);
            $groups[$group]['permissions'][] = ['key' => $key, 'label_en' => $definition['label_en'], 'label_id' => $definition['label_id'], 'requires' => $definition['requires'], 'grantable' => $grantable];
        }

        return array_values($groups);
    }
}

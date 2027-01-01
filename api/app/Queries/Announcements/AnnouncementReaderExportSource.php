<?php

namespace App\Queries\Announcements;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\Announcement;
use App\Models\User;
use App\Services\Announcements\AnnouncementCurrentEligibility;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final class AnnouncementReaderExportSource
{
    public const PROJECTION = 'news-readers';

    public const COLUMNS = ['announcement_id', 'announcement_title', 'scope', 'reader_name', 'first_read_at'];

    public function canExport(User $actor, ?string $team): bool
    {
        try {
            $this->requireActor($actor, $team);

            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    private function requireActor(User $actor, ?string $team): void
    {
        app(AddonPolicy::class)->requireEnabled(AddonKey::News);
        abort_unless($actor->isActive() && $actor->hasVerifiedEmail(), 403);
        if ($team === null) {
            $grants = app(PortalSession::class)->grantedCapabilities($actor);
            abort_unless(array_diff([PortalSession::ENTRY_PERMISSION, 'announcements.view', 'announcements.manage', 'announcements.readers.view', 'announcements.readers.export'], $grants) === [], 403);
        } else {
            abort_unless(app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace, 404);
            $grants = app(AnnouncementCurrentEligibility::class)->teamActorPermissions($actor, $team, adminRequired: true);
            abort_unless(array_diff(['team.announcements.view', 'team.announcements.manage', 'team.announcements.readers.view', 'team.announcements.readers.export'], $grants) === [], 403);
        }
    }

    public function authorize(User $actor, ?string $team, string $id): Announcement
    {
        abort_unless(Str::isUuid($id), 404);
        $this->requireActor($actor, $team);
        $query = Announcement::query()->from('announcements as announcement')->useWritePdo()
            ->where('announcement.id', $id)->where('announcement.publish_generation', 1);
        if ($team !== null) {
            $query->where('announcement.scope_kind', 'teams')->whereExists(fn (Builder $target) => $target->selectRaw('1')->from('announcement_teams as own')->whereColumn('own.announcement_id', 'announcement.id')->where('own.team_id', $team))
                ->whereNotExists(fn (Builder $target) => $target->selectRaw('1')->from('announcement_teams as foreign')->whereColumn('foreign.announcement_id', 'announcement.id')->where('foreign.team_id', '<>', $team));
        }
        $row = $query->first();
        abort_unless($row !== null, 404);

        return $row;
    }

    public function authorizeStored(User $actor, stdClass $export): stdClass
    {
        abort_unless($export->projection === self::PROJECTION && (int) $export->actor_access_revision === (int) $actor->access_revision, 404);
        $announcement = $this->authorize($actor, $export->workspace_team_id, $export->announcement_id);
        abort_unless((int) $announcement->publish_generation === (int) $export->publish_generation, 404);

        return $export;
    }

    public function scopeLabel(Announcement $announcement): string
    {
        if ($announcement->scope_kind === 'global') {
            return 'Global';
        }

        abort_unless(app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace, 404);

        return DB::table('announcement_teams as target')->useWritePdo()->join('teams', 'teams.id', '=', 'target.team_id')
            ->where('target.announcement_id', $announcement->id)->orderBy('target.team_id')->pluck('teams.name')->implode(', ');
    }
}

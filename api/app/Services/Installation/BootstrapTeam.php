<?php

namespace App\Services\Installation;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Teams\TeamMembershipService;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use RuntimeException;

final class BootstrapTeam
{
    /** @return array{name:string,description:string}|null */
    public function configured(): ?array
    {
        $name = config('bootstrap.team.name');
        $description = config('bootstrap.team.description');
        if (is_string($name)) {
            $name = trim($name);
        }
        if (is_string($description)) {
            $description = trim($description);
        }
        if (($name === null || $name === '') && ($description === null || $description === '')) {
            return null;
        }
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            throw new RuntimeException('Bootstrap team settings require the Teams workspace installation profile.');
        }
        $validated = Validator::make(['team_name' => $name, 'team_description' => $description], [
            'team_name' => ['required', 'string', 'max:120', 'regex:/\S/u'],
            'team_description' => ['nullable', 'string', 'max:500'],
        ])->validate();

        return ['name' => $validated['team_name'], 'description' => $validated['team_description'] ?? ''];
    }

    /** @param array{name:string,description:string} $input */
    public function create(User $administrator, array $input): Team
    {
        // This internal installer boundary may grant membership only to the exact, sole
        // newly created protected account, within the shared installation transaction.
        if (DB::transactionLevel() < 1 || app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace
            || User::query()->count() !== 1 || ! User::query()->whereKey($administrator->getKey())->exists()
            || Team::query()->exists() || AppAdminInvariant::before()['protected'] !== 1) {
            throw new RuntimeException('Bootstrap team requires the sole eligible initial protected administrator and an empty team catalog.');
        }
        $memberships = app(TeamMembershipService::class);
        $memberships->assertEligible($administrator);
        $team = Team::create(['name' => $input['name'], 'description' => $input['description'], 'icon' => null, 'active' => true, 'access_requests_open' => false])->refresh();
        $membership = $memberships->grantLocked($team, $administrator, [], true);
        $memberships->recordChangeLocked($team, $administrator, 'team.created', (string) $team->getKey(), [
            'actor_kind' => 'installer', 'initial_admin_membership_id' => $membership->getKey(),
            'team_admin' => true, 'access_requests_open' => false, 'icon' => null,
        ]);

        return $team;
    }
}

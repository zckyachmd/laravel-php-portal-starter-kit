<?php

namespace App\Http\Requests\Api\V1;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Foundation\Http\FormRequest;

final class TeamRoleOptionsRequest extends FormRequest
{
    private User $authorizedActor;

    private Team $authorizedTeam;

    public function authorize(TeamAccess $access): bool
    {
        $this->authorizedActor = $access->actor($this);
        $team = $this->route('team');
        abort_unless(is_string($team), 404);
        $this->authorizedTeam = Team::query()->useWritePdo()->whereKey($team)->firstOrFail();
        $workspace = TeamWorkspaceAccess::scopedRequest($this);
        $access->authorize($this->authorizedActor, $this->authorizedTeam, 'view_members', $workspace);
        abort_unless($access->canViewRoleOptions($this->authorizedActor, $this->authorizedTeam, $workspace), 403);

        return true;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ];
    }

    public function actor(): User
    {
        return $this->authorizedActor;
    }

    public function team(): Team
    {
        return $this->authorizedTeam;
    }
}

<?php

namespace App\Http\Requests\Api\V1;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Foundation\Http\FormRequest;
use LogicException;

final class TeamCandidateRequest extends FormRequest
{
    private User $authorizedActor;

    private ?Team $authorizedTeam = null;

    public function authorize(TeamAccess $access): bool
    {
        $this->authorizedActor = $access->actor($this);
        $team = $this->route('team');
        if (is_string($team)) {
            $this->authorizedTeam = Team::query()->useWritePdo()->whereKey($team)->firstOrFail();
            $access->authorize($this->authorizedActor, $this->authorizedTeam, 'manage_members', TeamWorkspaceAccess::scopedRequest($this));
        } else {
            abort_unless($access->global($this->authorizedActor, TeamAccess::MANAGE)
                && $access->global($this->authorizedActor, TeamAccess::ADMINS)
                && $access->global($this->authorizedActor, TeamAccess::MEMBERS), 403);
        }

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
        return $this->authorizedTeam ?? throw new LogicException('Team route required.');
    }
}

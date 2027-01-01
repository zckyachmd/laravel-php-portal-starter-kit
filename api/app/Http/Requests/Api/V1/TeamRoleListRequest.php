<?php

namespace App\Http\Requests\Api\V1;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Validator;
use LogicException;

final class TeamRoleListRequest extends FormRequest
{
    private User $authorizedActor;

    private ?Team $authorizedTeam = null;

    /** @var array<string,mixed> */
    private array $filters;

    public function authorize(TeamAccess $access): bool
    {
        $this->authorizedActor = $access->actor($this);
        $team = $this->route('team');
        if (is_string($team)) {
            $this->authorizedTeam = Team::query()->useWritePdo()->whereKey($team)->firstOrFail();
            $access->authorize($this->authorizedActor, $this->authorizedTeam, 'view_roles', TeamWorkspaceAccess::scopedRequest($this));
        } else {
            abort_unless(! TeamWorkspaceAccess::scopedRequest($this) && $access->global($this->authorizedActor, TeamAccess::ROLES), 403);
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

    protected function passedValidation(): void
    {
        // Keep pagination validation ahead of status and sort, as in the existing API.
        $this->filters = Validator::make($this->all(), ['status' => ['sometimes', 'in:active,archived,all'], 'sort' => ['sometimes', 'in:name'], 'direction' => ['sometimes', 'in:asc,desc']])->validate();
    }

    public function actor(): User
    {
        return $this->authorizedActor;
    }

    public function team(): Team
    {
        return $this->authorizedTeam ?? throw new LogicException('Team route required.');
    }

    /** @return array<string,mixed> */
    public function filters(): array
    {
        return [...$this->validated(), ...$this->filters];
    }
}

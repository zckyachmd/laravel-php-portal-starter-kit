<?php

namespace App\Http\Requests\Api\V1;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Validator;

final class TeamMembersRequest extends FormRequest
{
    private User $authorizedActor;

    private Team $authorizedTeam;

    /** @var array<string,mixed> */
    private array $filters;

    public function authorize(TeamAccess $access): bool
    {
        $this->authorizedActor = $access->actor($this);
        $this->authorizedTeam = Team::query()->useWritePdo()->whereKey($this->route('team'))->firstOrFail();
        $access->authorize($this->authorizedActor, $this->authorizedTeam, 'view_members', TeamWorkspaceAccess::scopedRequest($this));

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
        // Preserve the existing two-stage error contract: pagination precedes filters.
        $this->filters = Validator::make($this->all(), ['status' => ['sometimes', 'in:active,inactive,all'], 'role_id' => ['sometimes', 'uuid']])->validate();
        if (isset($this->filters['role_id'])) {
            abort_unless(app(TeamAccess::class)->canViewRoleOptions($this->authorizedActor, $this->authorizedTeam, TeamWorkspaceAccess::scopedRequest($this)), 403);
        }
    }

    public function actor(): User
    {
        return $this->authorizedActor;
    }

    public function team(): Team
    {
        return $this->authorizedTeam;
    }

    /** @return array<string,mixed> */
    public function filters(): array
    {
        return [...$this->validated(), ...$this->filters];
    }
}

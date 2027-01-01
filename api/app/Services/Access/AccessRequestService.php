<?php

namespace App\Services\Access;

use App\Actions\Admissions\MutateAccessRequest;
use App\Models\Team;
use App\Models\User;
use App\Queries\Admissions\AccessRequestQuery;
use Illuminate\Http\Request;

final class AccessRequestService
{
    public function __construct(private readonly AccessRequestQuery $readModel, private readonly MutateAccessRequest $mutations) {}

    public function own(Request $request): array
    {
        return $this->readModel->own($request);
    }

    public function targets(Request $request): array
    {
        return $this->readModel->targets($request);
    }

    public function create(Request $request, ?string $teamId, ?string $reason): array
    {
        return $this->mutations->create($request, $teamId, $reason);
    }

    public function cancel(Request $request, string $id, int $version): array
    {
        return $this->mutations->cancel($request, $id, $version);
    }

    public function listing(Request $request, ?string $teamId): array
    {
        return $this->readModel->listing($request, $teamId);
    }

    public function review(Request $request, ?string $teamId, string $id, int $version, bool $approve, ?string $roleId, ?int $roleVersion, ?string $reason): array
    {
        return $this->mutations->review($request, $teamId, $id, $version, $approve, $roleId, $roleVersion, $reason);
    }

    public function supersedeByDirectAssignmentLocked(User $actor, User $target, ?Team $team): void
    {
        $this->mutations->supersedeByDirectAssignmentLocked($actor, $target, $team);
    }
}

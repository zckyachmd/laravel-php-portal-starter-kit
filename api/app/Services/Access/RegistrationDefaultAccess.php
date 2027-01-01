<?php

namespace App\Services\Access;

use App\Actions\Admissions\ActivateRegistrationDefaultAccess;
use App\Actions\Admissions\UpdateRegistrationDefaultAccess;
use App\Models\User;
use App\Queries\Admissions\RegistrationDefaultAccessQuery;
use Illuminate\Http\Request;

/**
 * Narrow, versioned policy for *new public registrations*. Existing
 * admissions and invitation acceptance never depend on this service.
 */
final class RegistrationDefaultAccess
{
    public const TEAM_PERMISSIONS = RegistrationDefaultSelection::TEAM_PERMISSIONS;

    public function __construct(
        private readonly RegistrationDefaultSelection $selection,
        private readonly RegistrationDefaultAccessQuery $read,
        private readonly UpdateRegistrationDefaultAccess $update,
        private readonly RegistrationDefaultIntent $intents,
        private readonly ActivateRegistrationDefaultAccess $activation,
    ) {}

    public function canManage(User $actor): bool
    {
        return $this->selection->canManage($actor);
    }

    /** @return array<string,mixed> */
    public function presentation(User $actor): array
    {
        return $this->read->presentation($actor);
    }

    /** @param list<string> $ids */
    public function change(User $actor, bool $enabled, ?string $teamId, array $ids, int $version): void
    {
        $this->update->change($actor, $enabled, $teamId, $ids, $version);
    }

    /** @return array{items:list<array{id:string,name:string,permissions:list<string>,requires_mfa:bool}>,truncated:bool} */
    public function targets(User $actor, ?string $teamId, string $search): array
    {
        return $this->read->targets($actor, $teamId, $search);
    }

    /** Only called from the successful public-registration transaction. */
    public function stamp(User $user, int $authVersion): void
    {
        $this->intents->stamp($user, $authVersion);
    }

    public function pending(User $user): bool
    {
        return $this->intents->pending($user);
    }

    public function prospectiveMfa(User $user): bool
    {
        return $this->intents->prospectiveMfa($user);
    }

    /** Claim only the current account's stamped intent, never caller-supplied IDs. */
    public function activate(Request $request): void
    {
        $this->activation->execute($request);
    }
}

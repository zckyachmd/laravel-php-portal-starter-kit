<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Teams\TeamAccess;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class InvitationOfferAccess
{
    public function __construct(private readonly AdmissionAccess $access) {}

    public function available(): bool
    {
        return DB::table('permissions')->useWritePdo()->where('name', 'users.invitations.manage')->where('guard_name', 'web')->exists();
    }

    public function manager(Request $request, ?string $teamId, bool $lock = false): array
    {
        abort_unless($this->available(), 404);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        $actor = $this->access->actor($request, manager: true, lock: $lock);
        $team = $this->access->team($teamId, lock: $lock);
        if ($team !== null && ! $team->active && ! $lock) {
            abort_unless(app(TeamAccess::class)->global($actor, TeamAccess::INVITATIONS), 403);
        } else {
            $this->access->authorizeManager($actor, $team, invitation: true, workspace: $workspace);
        }

        return [$actor, $team, $workspace];
    }

    public function recipientEligibleForLookup(User $recipient, ?Team $team): bool
    {
        return $team === null || ($team->active && AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $recipient->getKey())->exists()
            && ! TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $recipient->getKey())->where('active', true)->exists());
    }

    public function appAccountAuthority(User $actor, User $target): bool
    {
        if (array_diff($target->getAllPermissions()->pluck('name')->all(), $actor->getAllPermissions()->pluck('name')->all()) !== []) {
            return false;
        }
        $protected = fn (User $account) => DB::table('model_has_roles as assignment')->useWritePdo()->join('app_role_definitions as definition', 'definition.role_id', '=', 'assignment.role_id')
            ->where('assignment.model_id', $account->getKey())->where('assignment.model_type', User::class)->whereNotNull('definition.system_kind')->whereNull('definition.archived_at')->exists();

        return ! $protected($target) || $protected($actor);
    }

    public function recipient(string $id, bool $lock = false): User
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $id) === 1 && (string) (int) $id === $id, 404);
        $query = User::query()->whereKey((int) $id);

        return ($lock ? $query->lockForUpdate() : $query->useWritePdo())->firstOrFail();
    }

    public function canProvision(User $issuer, bool $workspace): bool
    {
        $capabilities = app(PortalSession::class)->grantedCapabilities($issuer);

        return ! $workspace && $this->access->hasEntry($issuer)
            && in_array('users.invitations.manage', $capabilities, true)
            && in_array('users.invitations.provision', $capabilities, true)
            && in_array('users.view', $capabilities, true);
    }

    public function assertProvision(User $issuer, bool $workspace, string $email): void
    {
        abort_unless($this->canProvision($issuer, $workspace), 403);
        abort_if(User::query()->useWritePdo()->whereRaw('LOWER(email) = ?', [$email])->exists(), 409, 'The intended address is unavailable for new-account invitation.');
    }

    /** @param list<string> $permissions */
    public function assertNewRole(?Team $team, array $permissions): void
    {
        abort_unless($team === null ? in_array(PortalSession::ENTRY_PERMISSION, $permissions, true) : $team->active, 409, 'Choose an eligible onboarding role.');
    }

    private function assertUnboundOffer(User $issuer, ?Team $team, stdClass $row, bool $workspace): void
    {
        abort_unless($row->recipient_kind === 'new_account' && $row->recipient_user_id === null, 409);
        $this->assertProvision($issuer, $workspace, $row->recipient_email);
        $role = $this->access->role($issuer, $team, $this->roleId($row), invitation: true, workspace: $workspace);
        abort_unless($role['version'] === (int) $row->role_version, 409, 'The role changed. Issue a new invitation.');
        $this->assertNewRole($team, $role['permissions']);
    }

    private function uniqueNormalizedEmail(User $user, string $email): bool
    {
        $matches = User::query()->useWritePdo()->whereRaw('LOWER(email) = ?', [$email])->limit(2)->pluck('id');

        return $matches->count() === 1 && (string) $matches->first() === (string) $user->getKey();
    }

    public function matchesRecipient(User $recipient, stdClass $row): bool
    {
        if ($row->recipient_user_id !== null) {
            return (string) $row->recipient_user_id === (string) $recipient->getKey() && hash_equals($row->recipient_email, $recipient->email);
        }

        return $row->recipient_kind === 'new_account' && $recipient->isActive() && $recipient->hasVerifiedEmail()
            && hash_equals($row->recipient_email, Str::lower($recipient->email))
            && $this->uniqueNormalizedEmail($recipient, $row->recipient_email);
    }

    /**
     * A new-account invite may still target an account independently created
     * after issuance. Only an exact, unique, active verified address qualifies;
     * the offer remains unbound until an authenticated decision transaction.
     */
    public function assertCurrentUnboundOffer(User $issuer, ?Team $team, stdClass $row, bool $workspace): void
    {
        abort_unless($row->recipient_kind === 'new_account' && $row->recipient_user_id === null, 409);
        $matches = User::query()->useWritePdo()->whereRaw('LOWER(email) = ?', [$row->recipient_email])->limit(2)->get();
        if ($matches->isEmpty()) {
            $this->assertUnboundOffer($issuer, $team, $row, $workspace);

            return;
        }
        abort_unless($matches->count() === 1, 409);
        $recipient = $matches->firstOrFail();
        $this->assertOffer($issuer, $recipient, $team, $row, $workspace);
    }

    public function reviewUnbound(stdClass $row, bool $lock = false, bool $allowExisting = false): void
    {
        try {
            $query = User::query()->whereKey($row->issuer_user_id);
            $issuer = ($lock ? $query->lockForUpdate() : $query->useWritePdo())->firstOrFail();
            $team = $this->access->team($row->team_id === null ? null : (string) $row->team_id, lock: $lock);
            $workspace = (bool) ($row->issuer_workspace ?? false);
            $this->access->authorizeManager($issuer, $team, invitation: true, workspace: $workspace);
            if ($allowExisting) {
                $this->assertCurrentUnboundOffer($issuer, $team, $row, $workspace);
            } else {
                $this->assertUnboundOffer($issuer, $team, $row, $workspace);
            }
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }
            abort(404, 'Invitation unavailable.');
        } catch (ValidationException|ModelNotFoundException) {
            abort(404, 'Invitation unavailable.');
        }
    }

    public function reviewOffer(User $recipient, stdClass $row, bool $lock = false): array
    {
        try {
            abort_unless($recipient->isActive() && $recipient->hasVerifiedEmail() && $this->matchesRecipient($recipient, $row), 404);
            $query = User::query()->whereKey($row->issuer_user_id);
            $issuer = ($lock ? $query->lockForUpdate() : $query->useWritePdo())->firstOrFail();
            $team = $this->access->team($row->team_id === null ? null : (string) $row->team_id, lock: $lock);
            $workspace = (bool) ($row->issuer_workspace ?? false);
            $this->access->authorizeManager($issuer, $team, invitation: true, workspace: $workspace);
            $this->assertOffer($issuer, $recipient, $team, $row, $workspace);

            return [$issuer, $team];
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }
            abort(404, 'Invitation unavailable.');
        } catch (ValidationException|ModelNotFoundException) {
            abort(404, 'Invitation unavailable.');
        }
    }

    public function assertOffer(User $issuer, User $recipient, ?Team $team, stdClass $row, bool $workspace): void
    {
        abort_if($row->recipient_kind === 'new_account' && ! $this->canProvision($issuer, $workspace), 403);
        abort_if($issuer->is($recipient) || ($team === null && ! $this->appAccountAuthority($issuer, $recipient)), 403);
        abort_unless($this->matchesRecipient($recipient, $row) && $this->recipientEligibleForLookup($recipient, $team), 409);
        $role = $this->access->role($issuer, $team, $this->roleId($row), invitation: true, workspace: $workspace);
        abort_unless($role['version'] === (int) $row->role_version, 409, 'The role changed. Issue a new invitation.');
        $this->access->eligible($recipient, $team, $role['permissions'], $this->roleId($row), allowTeamOnly: $team !== null);
    }

    public function roleId(stdClass $row): string
    {
        return (string) ($row->scope === 'app' ? $row->app_role_id : $row->team_role_id);
    }
}

<?php

namespace App\Services\Access;

use App\Access\AccessMutationLock;
use App\Access\AdmissionAccess;
use App\Access\InvitationOfferAccess;
use App\Auth\AccessSettings;
use App\Jobs\SendPortalInvitation;
use App\Models\Team;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/** Shared invitation state operations; callers retain their exact authority and transaction boundaries. */
final class InvitationRecord
{
    public function __construct(private readonly AdmissionAccess $access, private readonly AccessSettings $settings, private readonly InvitationOfferAccess $offers) {}

    public function scope(?string $teamId): Builder
    {
        return DB::table('portal_invitations')->useWritePdo()->where('portal_invitations.scope', $teamId === null ? 'app' : 'team')->where('portal_invitations.team_id', $teamId);
    }

    public function emailAvailable(): bool
    {
        if (app()->environment('production') && config('queue.default') === 'sync') {
            return false;
        }
        $mailer = config('mail.default');
        $transport = is_string($mailer) ? config('mail.mailers.'.$mailer.'.transport') : null;

        // Only the bounded SMTP path is implemented and verified for invitation delivery.
        // Never route invitation secrets through log, log-failover or unbounded transports.
        $timeout = is_string($mailer) ? config('mail.mailers.'.$mailer.'.timeout') : null;
        $queue = config('queue.default');
        $retryAfter = is_string($queue) ? config('queue.connections.'.$queue.'.retry_after') : null;

        return $transport === 'smtp' && is_int($timeout) && $timeout >= 1 && $timeout <= 10
            && ($queue === 'sync' || (is_int($retryAfter) && $retryAfter > SendPortalInvitation::TIMEOUT));
    }

    public function failDelivery(string $id, int $generation): void
    {
        try {
            DB::transaction(function () use ($id, $generation): void {
                AccessMutationLock::acquire();
                $row = DB::table('portal_invitations')->where('id', $id)->lockForUpdate()->first();
                if ($row !== null && $row->state === 'pending' && $row->delivery_state === 'queued' && (int) $row->generation === $generation && $this->state($row, $this->settings->current(lock: true)) === 'pending') {
                    $this->deliveryStatus($row, 'failed');
                }
            });
        } catch (Throwable) {
            throw new RuntimeException('Invitation delivery processing failed.');
        }
    }

    public function deliveryStatus(stdClass $row, string $state): void
    {
        $next = (int) $row->version + 1;
        $this->change($row, ['delivery_state' => $state, 'delivery_attempts' => max(1, (int) $row->delivery_attempts), 'sent_at' => $state === 'sent' ? now() : null, 'version' => $next]);
        $this->access->record('invitation', (string) $row->id, null, 'delivery_'.$state, $next);
    }

    public function resolve(stdClass $row, User $actor, string $state, ?string $reason = null, ?User $bind = null): void
    {
        abort_if($bind !== null && ($row->recipient_user_id !== null || ! $this->offers->matchesRecipient($bind, $row)), 409);
        $version = (int) $row->version + 1;
        $this->change($row, ['state' => $state, 'version' => $version, 'resolution_reason' => $reason, 'accepted_at' => $state === 'accepted' ? now() : null, 'resolved_at' => now(), ...($bind === null ? [] : ['recipient_user_id' => $bind->getKey()])]);
        $this->access->record('invitation', (string) $row->id, $actor, $state, $version);
    }

    public function change(stdClass $row, array $attributes): void
    {
        abort_if((int) $row->version >= 9007199254740990, 409, 'Invitation revision unavailable.');
        $changed = DB::table('portal_invitations')->where('id', $row->id)->where('state', 'pending')->where('version', $row->version)->update([...$attributes, 'updated_at' => now()]);
        abort_unless($changed === 1, 409, 'The invitation changed. Reload it.');
    }

    public function assertPending(stdClass $row, int $version, array $policy): void
    {
        abort_unless($this->state($row, $policy) === 'pending' && (int) $row->version === $version && $version < 9007199254740990, 409, 'The invitation changed. Reload it.');
    }

    public function state(stdClass $row, array $policy): string
    {
        if ($row->state !== 'pending') {
            return (string) $row->state;
        }
        if (CarbonImmutable::parse($row->expires_at)->lessThanOrEqualTo(now())) {
            return 'expired';
        }

        return $policy['invitation_enabled'] && (int) $row->invitation_epoch === $policy['invitation_epoch'] ? 'pending' : 'invalidated';
    }

    public function read(string $id): stdClass
    {
        return DB::table('portal_invitations')->useWritePdo()->where('id', $id)->firstOrFail();
    }

    public function present(stdClass $row, array $policy, ?User $actor = null, ?Team $team = null, bool $workspace = false): array
    {
        $recipient = $row->recipient_user_id === null ? null : User::query()->useWritePdo()->whereKey($row->recipient_user_id)->firstOrFail(['id', 'name', 'email', 'email_verified_at', 'deactivated_at']);
        $state = $this->state($row, $policy);
        $canRotate = false;
        if ($state === 'pending' && $actor !== null && ($row->delivery_method === 'manual_code' || $this->emailAvailable())) {
            try {
                $this->access->authorizeManager($actor, $team, invitation: true, workspace: $workspace);
                if ($recipient === null) {
                    $this->offers->assertCurrentUnboundOffer($actor, $team, $row, $workspace);
                } else {
                    $this->offers->assertOffer($actor, $recipient, $team, $row, $workspace);
                }
                $canRotate = true;
            } catch (HttpExceptionInterface $error) {
                if ($error->getStatusCode() >= 500) {
                    throw $error;
                }
            } catch (ValidationException|ModelNotFoundException) {
                // A stale offer remains visible and revocable, but cannot be renewed.
            }
        }

        return ['id' => (string) $row->id, 'scope' => $row->scope, 'team_id' => $row->team_id === null ? null : (string) $row->team_id, 'team_name' => $this->teamName($row),
            'recipient_kind' => $row->recipient_kind, 'recipient_id' => $row->recipient_user_id === null ? null : (string) $row->recipient_user_id, 'recipient_name' => $recipient?->name, 'recipient_email' => $row->recipient_email,
            'role_id' => $this->offers->roleId($row), 'role_name' => $this->roleName($row), 'state' => $state, 'delivery_method' => $row->delivery_method, 'delivery_state' => $row->delivery_state,
            'version' => (int) $row->version, 'created_at' => $this->time($row->created_at), 'expires_at' => $this->time($row->expires_at), 'sent_at' => $row->sent_at === null ? null : $this->time($row->sent_at),
            'can_revoke' => $state === 'pending', 'can_rotate' => $canRotate];
    }

    public function teamName(stdClass $row): ?string
    {
        return $row->team_id === null ? null : DB::table('teams')->where('id', $row->team_id)->value('name');
    }

    public function roleName(stdClass $row): string
    {
        return (string) ($row->scope === 'app' ? DB::table('roles')->where('id', $this->offers->roleId($row))->value('name') : DB::table('team_roles')->where('team_id', $row->team_id)->where('id', $this->offers->roleId($row))->value('name'));
    }

    public function time(mixed $value): string
    {
        return CarbonImmutable::parse($value)->utc()->toIso8601String();
    }

    public function digest(string $code): string
    {
        return hash('sha256', $code);
    }
}

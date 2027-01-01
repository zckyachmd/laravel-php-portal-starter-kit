<?php

namespace App\Actions\Admissions;

use App\Enums\Mail\MailDeliverySource;
use App\Jobs\SendPortalInvitation;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Access\InvitationOfferAccess;
use App\Services\Access\InvitationRecord;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Settings\AccessSettings;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

final class MutateInvitation
{
    public function __construct(
        private readonly AdmissionAccess $access,
        private readonly AccessSettings $settings,
        private readonly InvitationOfferAccess $offers,
        private readonly InvitationRecord $records,
    ) {}

    public function issue(Request $request, ?string $teamId, array $input): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $input): array {
            AccessMutationLock::acquire();
            [$issuer, $team, $workspace] = $this->offers->manager($request, $teamId, lock: true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            abort_unless($policy['invitation_enabled'], 409, 'Invitations are unavailable.');
            if ($input['delivery_method'] === 'email_link') {
                abort_unless($this->records->emailAvailable(), 503, 'Email invitation delivery is unavailable.');
            }
            $new = ($input['recipient_kind'] ?? 'registered') === 'new_account';
            $recipient = $new ? null : $this->offers->recipient($input['recipient_id'], lock: true);
            $email = $recipient === null ? Str::lower($input['recipient_email']) : $recipient->email;
            if ($recipient === null) {
                $this->offers->assertProvision($issuer, $workspace, $email);
            } else {
                abort_if($issuer->is($recipient) || ($team === null && ! $this->offers->appAccountAuthority($issuer, $recipient)), 403);
                abort_unless($this->offers->recipientEligibleForLookup($recipient, $team), 409, 'The account is not eligible.');
            }
            $role = $this->access->role($issuer, $team, $input['role_id'], invitation: true, workspace: $workspace);
            abort_unless($role['version'] === $input['role_definition_version'], 409, 'The role changed. Reload its current definition.');
            if ($recipient === null) {
                $this->offers->assertNewRole($team, $role['permissions']);
            } else {
                $this->access->eligible($recipient, $team, $role['permissions'], $input['role_id'], allowTeamOnly: $team !== null);
            }
            abort_if($this->records->scope($teamId)->where(fn (Builder $q) => $q->whereRaw('LOWER(recipient_email) = ?', [Str::lower($email)])->when($recipient !== null, fn (Builder $q) => $q->orWhere('recipient_user_id', $recipient?->getKey())))->where('state', 'pending')->where('invitation_epoch', $policy['invitation_epoch'])->where('expires_at', '>', now())->exists(), 409, 'An invitation is already pending for this account and scope.');
            $id = (string) Str::uuid7();
            $code = $this->newCode();
            $method = $input['delivery_method'];
            DB::table('invitations')->insert([
                'id' => $id, 'scope' => $teamId === null ? 'app' : 'team', 'team_id' => $teamId,
                ...($team !== null ? ['issuer_workspace' => $workspace] : []),
                'app_role_id' => $teamId === null ? $input['role_id'] : null, 'team_role_id' => $teamId === null ? null : $input['role_id'],
                'issuer_user_id' => $issuer->getKey(), 'recipient_user_id' => $recipient?->getKey(), 'recipient_email' => $email, 'recipient_kind' => $new ? 'new_account' : 'registered',
                'token_digest' => $this->records->digest($code), 'state' => 'pending', 'delivery_method' => $method, 'delivery_state' => $method === 'manual_code' ? 'not_sent' : 'queued',
                'invitation_epoch' => $policy['invitation_epoch'], 'version' => 1, 'generation' => 1, 'role_version' => $role['version'],
                'expires_at' => now()->addHours($input['expires_in_hours']), 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->access->record('invitation', $id, $issuer, $workspace ? 'issued_workspace' : 'issued', 1);

            $intent = $method === 'email_link'
                ? app(MailDeliveryLedger::class)->queue(MailDeliverySource::Invitation, [['kind' => 'to', 'address' => $email]], $id, $recipient === null ? null : (string) $recipient->getKey(), sourceGeneration: 1, requestedAt: now())
                : null;

            return ['id' => $id, 'code' => $code, 'method' => $method, 'generation' => 1, 'mail_intent' => $intent];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->receipt($result);
    }

    public function rotate(Request $request, ?string $teamId, string $id, int $version, int $hours, ?\Closure $onRotated = null, bool $preserveExpiry = false): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $id, $version, $hours, $onRotated, $preserveExpiry): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->offers->manager($request, $teamId, lock: true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->records->scope($teamId)->where('id', $id)->lockForUpdate()->firstOrFail();
            $this->records->assertPending($row, $version, $policy);
            abort_if($row->delivery_method === 'email_link' && ! $this->records->emailAvailable(), 503, 'Email invitation delivery is unavailable.');
            if ($row->recipient_user_id === null) {
                $this->offers->assertCurrentUnboundOffer($actor, $team, $row, $workspace);
            } else {
                $recipient = User::query()->whereKey($row->recipient_user_id)->lockForUpdate()->firstOrFail();
                $this->offers->assertOffer($actor, $recipient, $team, $row, $workspace);
            }
            $code = $this->newCode();
            $generation = (int) $row->generation + 1;
            abort_if($generation >= 9007199254740990, 409, 'Invitation revision unavailable.');
            $next = (int) $row->version + 1;
            $this->records->change($row, ['issuer_user_id' => $actor->getKey(), ...($team !== null ? ['issuer_workspace' => $workspace] : []), 'token_digest' => $this->records->digest($code), 'generation' => $generation, 'version' => $next,
                'delivery_state' => $row->delivery_method === 'manual_code' ? 'not_sent' : 'queued', 'delivery_attempts' => 0, 'sent_at' => null, 'expires_at' => $preserveExpiry ? $row->expires_at : now()->addHours($hours)]);
            $this->access->record('invitation', $id, $actor, $workspace ? 'rotated_workspace' : 'rotated', $next);

            $intent = $row->delivery_method === 'email_link'
                ? app(MailDeliveryLedger::class)->queue(MailDeliverySource::Invitation, [['kind' => 'to', 'address' => $row->recipient_email]], $id, $row->recipient_user_id === null ? null : (string) $row->recipient_user_id, sourceGeneration: $generation, requestedAt: now())
                : null;

            if ($onRotated !== null) {
                $onRotated($intent);
            }

            return ['id' => $id, 'code' => $code, 'method' => $row->delivery_method, 'generation' => $generation, 'mail_intent' => $intent];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->receipt($result);
    }

    public function revoke(Request $request, ?string $teamId, string $id, int $version, string $reason): array
    {
        DB::transaction(function () use ($request, $teamId, $id, $version, $reason): void {
            AccessMutationLock::acquire();
            [$actor] = $this->offers->manager($request, $teamId, lock: true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->records->scope($teamId)->where('id', $id)->lockForUpdate()->firstOrFail();
            $this->records->assertPending($row, $version, $policy);
            $this->records->resolve($row, $actor, 'revoked', $reason);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return ['invitation' => $this->records->present($this->records->read($id), $this->settings->current())];
    }

    private function receipt(array $result): array
    {
        if ($result['method'] === 'email_link') {
            try {
                Bus::dispatch(new SendPortalInvitation($result['id'], $result['generation'], $result['code'], $result['mail_intent']));
            } catch (Throwable) {
                $this->records->failDelivery($result['id'], $result['generation']);
            }
        }

        $row = $this->records->read($result['id']);
        $actor = User::query()->useWritePdo()->whereKey($row->issuer_user_id)->firstOrFail();
        $team = $this->access->team($row->team_id === null ? null : (string) $row->team_id);

        return ['invitation' => $this->records->present($row, $this->settings->current(), $actor, $team, (bool) ($row->issuer_workspace ?? false)), 'manual_code' => $result['method'] === 'manual_code' ? $result['code'] : null];
    }

    private function newCode(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }
}

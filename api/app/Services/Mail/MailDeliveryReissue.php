<?php

namespace App\Services\Mail;

use App\Actions\Admissions\MutateInvitation;
use App\Enums\Mail\MailDeliverySource;
use App\Models\MailDelivery;
use App\Models\User;
use App\Services\Access\InvitationOfferAccess;
use App\Services\Access\InvitationRecord;
use App\Services\Settings\AccessSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class MailDeliveryReissue
{
    public function __construct(private readonly MailDeliveryMonitorAccess $access) {}

    public function can(Request $request, User $actor, MailDelivery $delivery, string $action): bool
    {
        $permission = $action === 'retry' ? MailDeliveryPermissionCatalog::RETRY : MailDeliveryPermissionCatalog::RESEND;
        if (! $this->access->permits($actor, $permission)) {
            return false;
        }
        try {
            return $this->eligibleInvitation($request, $delivery, $action) !== null;
        } catch (HttpExceptionInterface $exception) {
            if ($exception->getStatusCode() >= 500) {
                throw $exception;
            }

            return false;
        }
    }

    public function run(Request $request, User $actor, string $id, string $action, string $reason): string
    {
        $delivery = MailDelivery::query()->useWritePdo()->unexpired()->whereKey($id)->first([
            'id', 'source', 'state', 'failure_code', 'accepted_at', 'source_reference', 'source_generation', 'preview_expires_at',
        ]);
        abort_unless($delivery !== null && $this->can($request, $actor, $delivery, $action), 409, 'This email cannot be reissued.');
        $invite = $this->eligibleInvitation($request, $delivery, $action);
        abort_unless($invite !== null, 409, 'This email cannot be reissued.');
        $intent = null;
        // Reuse the domain's rotation, CAS and authorization. No old link or payload is replayed.
        // Audit and the new intent commit with rotation, before its existing post-commit dispatch.
        app(MutateInvitation::class)->rotate(
            $request, $invite->team_id === null ? null : (string) $invite->team_id, (string) $invite->id,
            (int) $invite->version, 24,
            function (?string $newIntent) use ($request, $actor, $id, $action, $reason, &$intent): void {
                $current = $this->access->actor($request,
                    $action === 'retry' ? MailDeliveryPermissionCatalog::RETRY : MailDeliveryPermissionCatalog::RESEND);
                abort_unless($current->is($actor), 403);
                abort_unless($newIntent !== null, 409, 'This email cannot be reissued.');
                app(MailDeliveryMonitor::class)->audit($actor, $id, $action === 'retry' ? 'retried' : 'resent', $reason);
                $intent = $newIntent;
            },
            preserveExpiry: true,
        );
        abort_unless(is_string($intent), 409, 'This email cannot be reissued.');

        return $intent;
    }

    private function eligibleInvitation(Request $request, MailDelivery $delivery, string $action): ?stdClass
    {
        if (! in_array($action, ['retry', 'resend'], true)
            || $delivery->source !== MailDeliverySource::Invitation->value
            || $delivery->state !== ($action === 'retry' ? 'failed' : 'accepted')
            || ($action === 'retry' && $delivery->failure_code !== 'pre_transport_failure')
            || ($action === 'resend' && $delivery->accepted_at === null)
            || $delivery->source_reference === null || $delivery->source_generation === null
            || now()->gte($delivery->preview_expires_at)) {
            return null;
        }
        $recipients = $delivery->recipients()->useWritePdo()->limit(2)->get(['kind', 'encrypted_address']);
        if ($recipients->count() !== 1 || $recipients[0]->kind !== 'to' || ! is_string($recipients[0]->encrypted_address)) {
            return null;
        }
        $invite = DB::table('invitations')->useWritePdo()->where('id', $delivery->source_reference)->first();
        if ($invite === null || (int) $invite->generation !== (int) $delivery->source_generation
            || $invite->delivery_method !== 'email_link'
            || app(InvitationRecord::class)->state($invite, app(AccessSettings::class)->current()) !== 'pending'
            || $invite->recipient_email !== Crypt::decryptString($recipients[0]->encrypted_address)) {
            return null;
        }
        $offers = app(InvitationOfferAccess::class);
        [$actor, $team, $workspace] = $offers->manager($request, $invite->team_id === null ? null : (string) $invite->team_id);
        if ($invite->recipient_user_id === null) {
            $offers->assertCurrentUnboundOffer($actor, $team, $invite, $workspace);
        } else {
            $recipient = User::query()->useWritePdo()->find($invite->recipient_user_id);
            if ($recipient === null || $recipient->email !== $invite->recipient_email) {
                return null;
            }
            $offers->assertOffer($actor, $recipient, $team, $invite, $workspace);
        }

        return $invite;
    }
}

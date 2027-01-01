<?php

use App\Enums\Mail\MailDeliveryOutcome;
use App\Enums\Mail\MailDeliverySource;
use App\Jobs\SendPortalInvitation;
use App\Jobs\SendPortalPasswordResetLink;
use App\Models\User;
use App\Notifications\AssistedResetPassword;
use App\Services\Access\InvitationService;
use App\Services\Auth\PortalSession;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\MailDeliveryMonitorAccess;
use App\Services\Mail\MailDeliveryPermissionCatalog;
use App\Services\Mail\MailDeliveryTransport;
use App\Services\Settings\AccessSettings;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mime\RawMessage;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

function nativeMailFixture(): ArrayTransport
{
    setForceMfaFixture(false);
    config([
        'app.url' => 'https://portal.example.test',
        'mail.default' => 'smtp',
        'mail.mailers.smtp.host' => 'smtp.example.test',
        'mail.mailers.smtp.port' => 1025,
        'mail.mailers.smtp.timeout' => 10,
        'mail.mailers.smtp.scheme' => 'smtp',
        'mail.mailers.smtp.url' => null,
        'mail.from.address' => 'portal@example.test',
        'queue.default' => 'sync',
    ]);
    // Exercise actual Laravel MailChannel/views/native events without any network or SMTP server.
    $transport = new ArrayTransport;
    Mail::mailer('smtp')->setSymfonyTransport($transport);

    return $transport;
}

function assertNativeDelivery(string $source, string $address, bool $hasAction = true): void
{
    $row = DB::table('mail_deliveries')->where('source', $source)->sole();
    expect($row->state)->toBe('accepted')->and((int) $row->attempt_count)->toBe(1)
        ->and($row->accepted_at)->not->toBeNull()->and($row->requested_at)->not->toBeNull();
    $receiver = DB::table('mail_delivery_recipients')->where('delivery_id', $row->id)->sole();
    expect(Crypt::decryptString($receiver->encrypted_address))->toBe($address)
        ->and($receiver->encrypted_address)->not->toContain($address)
        ->and($receiver->masked_address)->not->toContain('example.test');
    $attempt = DB::table('mail_delivery_attempts')->where('delivery_id', $row->id)->sole();
    expect($attempt->state)->toBe('accepted')->and($attempt->failure_code)->toBeNull();
    $html = Crypt::decryptString($row->preview_html);
    $text = Crypt::decryptString($row->preview_text);
    expect($html)->toContain('max-width:560px', 'data:image/png;base64,', "default-src 'none'")
        ->not->toContain('https://portal.example.test', 'synthetic-assist-token', 'href=', '<script', $address);
    expect($text)->not->toContain('https://portal.example.test', 'synthetic-assist-token', $address);
    if ($hasAction) {
        expect($html)->toContain('aria-disabled="true"', '[Private link hidden]')
            ->and($text)->toContain('[Private link hidden]');
    } else {
        expect($html)->not->toContain('aria-disabled="true"', '[Private link hidden]');
    }
}

it('sends ordinary account verification and recovery through actual tracked native notification flow', function (): void {
    $transport = nativeMailFixture();
    $unverified = User::factory()->unverified()->create(['email' => 'verify@example.test']);
    $unverified->sendEmailVerificationNotification();
    assertNativeDelivery('verify', 'verify@example.test');
    $account = User::factory()->create(['email' => 'recover@example.test']);
    $job = new SendPortalPasswordResetLink($account->email, app(AccessSettings::class)->current()['recovery_epoch']);
    $this->travel(2)->minutes();
    $job->handle();
    assertNativeDelivery('reset', 'recover@example.test');
    $reset = DB::table('mail_deliveries')->where('source', 'reset')->sole();
    expect(Carbon::parse($reset->requested_at)->lt(Carbon::parse($reset->created_at)))->toBeTrue();
    expect($transport->messages())->toHaveCount(2);
    expect(DB::table('password_reset_tokens')->where('email', $account->email)->exists())->toBeTrue();
    (new SendPortalPasswordResetLink('not-found@example.test', app(AccessSettings::class)->current()['recovery_epoch']))->handle();
    expect($transport->messages())->toHaveCount(2)->and(DB::table('mail_deliveries')->count())->toBe(2);
});

it('sends the actual invitation job exactly once with a private code and never stores that link in the preview', function (): void {
    $transport = nativeMailFixture();
    Queue::fake();
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'users.view', 'users.invitations.manage']);
    $target = User::factory()->create(['email' => 'invited@example.test']);
    $role = Role::create(['name' => 'Synthetic native invitation role', 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($role->name), 'version' => 1]);
    $role->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    $this->actingAs($actor, 'web')->withSession([
        'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor),
        'auth.password_confirmed_at' => now()->timestamp,
    ])->postJson('/api/v1/users/invitations', [
        'recipient_id' => (string) $target->id, 'role_id' => (string) $role->id, 'role_definition_version' => 1,
        'delivery_method' => 'email_link', 'expires_in_hours' => 72,
    ])->assertCreated()->assertJsonPath('manual_code', null);
    $job = Queue::pushed(SendPortalInvitation::class)->sole();
    $job->handle(app(InvitationService::class));
    assertNativeDelivery('invitation', $target->email);
    $job->handle(app(InvitationService::class));
    expect($transport->messages())->toHaveCount(1);
    expect($transport->messages()->sole()->getOriginalMessage()->getHtmlBody())->toContain('/invitation#code=');
});

it('sends pending email and security notification to their distinct authorized addresses after actual promotion', function (): void {
    $transport = nativeMailFixture();
    $account = User::factory()->create(['email' => 'previous@example.test', 'password' => Hash::make('synthetic-change-password')]);
    $account->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    $this->actingAs($account, 'web')->withSession([
        'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($account),
        'auth.password_confirmed_at' => now()->timestamp,
    ])->patchJson('/api/v1/account/profile', ['name' => $account->name, 'username' => $account->username, 'email' => 'pending@example.test'])
        ->assertOk()->assertJsonPath('email', 'previous@example.test')->assertJsonPath('pending_email', 'pending@example.test');
    assertNativeDelivery('pending', 'pending@example.test');
    $message = $transport->messages()->sole()->getOriginalMessage();
    preg_match('/href="([^"]+)" class="link"/', $message->getHtmlBody(), $match);
    expect($match)->toHaveCount(2);
    $url = html_entity_decode($match[1], ENT_QUOTES);
    $relative = parse_url($url, PHP_URL_PATH).'?'.parse_url($url, PHP_URL_QUERY);
    $this->get($relative)->assertRedirect('/account/profile?email-change=verified');
    assertNativeDelivery('changed', 'previous@example.test', false);
    expect($account->fresh()->email)->toBe('pending@example.test')->and($transport->messages())->toHaveCount(2);
    $this->getJson($relative)->assertForbidden();
    expect($transport->messages())->toHaveCount(2);
});

it('renders assisted recovery native template through a claimed synthetic intent without enabling the unavailable team recovery permission', function (): void {
    $transport = nativeMailFixture();
    $account = User::factory()->create(['email' => 'assisted@example.test']);
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::AssistedReset, [['kind' => 'to', 'address' => $account->email]], accountId: (string) $account->id, requestedAt: now());
    expect(app(MailDeliveryTransport::class)->run($id, fn () => $account->notifyNow(new AssistedResetPassword('synthetic-assist-token'))))->toBe(MailDeliveryOutcome::Accepted);
    assertNativeDelivery('assisted_reset', $account->email);
    expect($transport->messages())->toHaveCount(1);
});

it('keeps configured monitor capability on ambiguous native transport failure, never replays or exposes provider diagnostics', function (): void {
    nativeMailFixture();
    $transport = new class extends ArrayTransport
    {
        public int $calls = 0;

        public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
        {
            $this->calls++;
            throw new RuntimeException('synthetic provider diagnostic must stay private');
        }
    };
    Mail::mailer('smtp')->setSymfonyTransport($transport);
    $account = User::factory()->create(['email' => 'ambiguous@example.test']);
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::AssistedReset, [['kind' => 'to', 'address' => $account->email]], accountId: (string) $account->id);
    $attempt = fn () => $account->notifyNow(new AssistedResetPassword('synthetic-uncertain-token'));
    expect(app(MailDeliveryTransport::class)->run($id, $attempt))->toBe(MailDeliveryOutcome::Uncertain)
        ->and(app(MailDeliveryTransport::class)->run($id, $attempt))->toBeNull()
        ->and($transport->calls)->toBe(1)
        ->and(app(MailDeliveryMonitorAccess::class)->configured())->toBeTrue();
    $row = DB::table('mail_deliveries')->where('id', $id)->sole();
    expect($row->failure_code)->toBe('acceptance_unknown')->and($row->accepted_at)->toBeNull();
    expect(json_encode($row))->not->toContain('synthetic provider diagnostic', 'synthetic-uncertain-token', 'ambiguous@example.test');
    expect(DB::table('mail_delivery_attempts')->where('delivery_id', $id)->count())->toBe(1);
});

it('reissues eligible invitation mail through actual password proof and native transport, exactly once', function (string $action): void {
    $transport = nativeMailFixture();
    Queue::fake();
    $p = MailDeliveryPermissionCatalog::class;
    $actor = User::factory()->create(['password' => Hash::make('synthetic-reissue-fixture-only')]);
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'users.view', 'users.invitations.manage', $p::VIEW, $p::DETAIL, $p::RETRY, $p::RESEND]);
    $target = User::factory()->create(['email' => 'reissue@example.test']);
    $role = Role::create(['name' => 'Synthetic reissue role', 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($role->name), 'version' => 1]);
    $role->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'synthetic-reissue-fixture-only'])->assertCreated();
    $invite = $this->postJson('/api/v1/users/invitations', [
        'recipient_id' => (string) $target->id, 'role_id' => (string) $role->id, 'role_definition_version' => 1,
        'delivery_method' => 'email_link', 'expires_in_hours' => 72,
    ])->assertCreated()->json('invitation.id');
    $id = DB::table('mail_deliveries')->where('source_reference', $invite)->value('id');
    $original = DB::table('invitations')->where('id', $invite)->first();
    $first = Queue::pushed(SendPortalInvitation::class)->sole();
    if ($action === 'retry') {
        // Invalid configured timeout fails before any SMTP interaction, not after a possibly accepted send.
        config(['mail.mailers.smtp.timeout' => 0]);
    }
    $first->handle(app(InvitationService::class));
    config(['mail.mailers.smtp.timeout' => 10]);
    expect($transport->messages())->toHaveCount($action === 'retry' ? 0 : 1);
    $before = DB::table('mail_deliveries')->where('id', $id)->first();
    expect($before->state)->toBe($action === 'retry' ? 'failed' : 'accepted');
    expect($before->failure_code)->toBe($action === 'retry' ? 'pre_transport_failure' : null);
    $base = '/api/v1/operations/email-delivery/'.$id;
    $this->getJson($base)->assertOk()->assertJsonPath('can_retry', $action === 'retry')->assertJsonPath('can_resend', $action === 'resend');
    $this->postJson($base.'/'.$action, ['reason' => 'Synthetic authorized reissue'])->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'wrong'])->assertUnprocessable();
    $this->postJson($base.'/'.$action, ['reason' => 'Synthetic authorized reissue'])->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'synthetic-reissue-fixture-only'])->assertCreated();
    $next = $this->postJson($base.'/'.$action, ['reason' => 'Synthetic authorized reissue'])->assertStatus(202)->json('id');
    expect($next)->not->toBe($id);
    $rotated = DB::table('invitations')->where('id', $invite)->first();
    expect((int) $rotated->generation)->toBe(2)->and($rotated->expires_at)->toBe($original->expires_at)->and($rotated->token_digest)->not->toBe($original->token_digest);
    $audit = DB::table('mail_delivery_access_events')->where('delivery_id', $id)->sole();
    expect($audit->action)->toBe($action === 'retry' ? 'retried' : 'resent')->and(Crypt::decryptString($audit->encrypted_reason))->toBe('Synthetic authorized reissue');
    $this->getJson($base)->assertOk()->assertJsonPath('can_retry', false)->assertJsonPath('can_resend', false);
    $this->getJson('/api/v1/operations/email-delivery/'.$next)->assertOk()->assertJsonPath('state', 'queued');
    $job = Queue::pushed(SendPortalInvitation::class)->last();
    expect($job->generation)->toBe(2);
    $job->handle(app(InvitationService::class));
    $job->handle(app(InvitationService::class));
    $first->handle(app(InvitationService::class));
    $new = DB::table('mail_deliveries')->where('id', $next)->first();
    expect($new->state)->toBe('accepted')->and((int) $new->source_generation)->toBe(2)->and((int) $new->attempt_count)->toBe(1);
    expect($transport->messages())->toHaveCount($action === 'retry' ? 1 : 2);
    expect(Crypt::decryptString($new->preview_html))->not->toContain('/invitation#code=', 'reissue@example.test');
    if ($action === 'resend') {
        expect($transport->messages()->first()->getOriginalMessage()->getHtmlBody())->not->toBe($transport->messages()->last()->getOriginalMessage()->getHtmlBody());
    }
    $this->travel(73)->hours();
    $nextPath = '/api/v1/operations/email-delivery/'.$next;
    $this->getJson($nextPath)->assertOk()->assertJsonPath('can_resend', false)->assertJsonPath('can_retry', false);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'synthetic-reissue-fixture-only'])->assertCreated();
    $this->postJson($nextPath.'/resend', ['reason' => 'Expired source'])->assertConflict();
    Queue::assertPushed(SendPortalInvitation::class, 2);
    $this->travelBack();
})->with(['retry', 'resend']);

it('does not advertise or execute generic replay for every other native mail source', function (): void {
    nativeMailFixture();
    $p = MailDeliveryPermissionCatalog::class;
    $actor = User::factory()->create(['password' => Hash::make('synthetic-reissue-denied')]);
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, $p::VIEW, $p::DETAIL, $p::RETRY, $p::RESEND]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $ledger = app(MailDeliveryLedger::class);
    foreach (MailDeliverySource::cases() as $source) {
        if ($source === MailDeliverySource::Invitation) {
            continue;
        }
        foreach (['retry' => MailDeliveryOutcome::Failed, 'resend' => MailDeliveryOutcome::Accepted] as $action => $outcome) {
            $id = $ledger->queue($source, [['kind' => 'to', 'address' => 'other-source@example.test']]);
            $ledger->finish($id, $ledger->claim($id), $outcome);
            $path = '/api/v1/operations/email-delivery/'.$id;
            $this->getJson($path)->assertOk()->assertJsonPath('can_retry', false)->assertJsonPath('can_resend', false);
            $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'synthetic-reissue-denied'])->assertCreated();
            $this->postJson($path.'/'.$action, ['reason' => 'Disallowed generic replay'])->assertConflict();
            $this->travel(61)->seconds();
        }
    }
    expect(DB::table('mail_deliveries')->count())->toBe(12);
    expect(DB::table('mail_delivery_access_events')->count())->toBe(0);
    $this->travelBack();
});

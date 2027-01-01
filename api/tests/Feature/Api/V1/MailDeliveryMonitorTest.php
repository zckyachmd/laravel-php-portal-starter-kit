<?php

use App\Enums\Mail\MailDeliveryOutcome;
use App\Enums\Mail\MailDeliverySource;
use App\Jobs\SendPortalInvitation;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\MailDeliveryPermissionCatalog as Permission;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => 'smtp.example.test', 'mail.mailers.smtp.port' => 1025,
        'mail.mailers.smtp.timeout' => 10, 'mail.mailers.smtp.scheme' => 'smtp', 'mail.mailers.smtp.url' => null,
        'mail.from.address' => 'portal@example.test', 'queue.default' => 'sync']);
});

function mailMonitorActor(array $permissions): User
{
    $user = User::factory()->create();
    $user->givePermissionTo([PortalSession::ENTRY_PERMISSION, ...$permissions]);

    return $user;
}

function mailMonitorSession(User $user, bool $fresh = false): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
        'auth.password_confirmed_at' => $fresh ? now()->timestamp : null];
}

it('gates SMTP monitor navigation and reads and never exposes hidden recipients in ordinary projections', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::Invitation, [
        ['kind' => 'to', 'address' => 'first@example.test'],
        ['kind' => 'cc', 'address' => 'copy@example.test'],
        ['kind' => 'bcc', 'address' => 'hidden@example.test'],
    ]);
    $attempt = $ledger->claim($id);
    $ledger->finish($id, $attempt, MailDeliveryOutcome::Accepted);
    $base = '/api/v1/operations/email-delivery';
    $actor = mailMonitorActor([Permission::VIEW]);
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor));
    $this->getJson('/api/v1/navigation')->assertOk()->assertJsonFragment(['route_key' => 'email-delivery', 'parent_id' => 'communication'])->assertJsonFragment(['id' => 'communication', 'label_en' => 'Communication']);
    $list = $this->getJson($base)->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.recipient_count', 2)
        ->assertJsonPath('can_detail', false)->json();
    expect(json_encode($list))->not->toContain('hidden@example.test', 'copy@example.test', 'first@example.test', 'bcc');
    $this->getJson($base.'/'.$id)->assertForbidden();
    $actor->givePermissionTo([Permission::DETAIL, Permission::REVEAL]);
    $actor->forceFill(['password' => Hash::make('synthetic-recipient-password')])->save();
    $this->actingAs($actor->fresh(), 'web')->withSession(mailMonitorSession($actor));
    $detail = $this->getJson($base.'/'.$id)->assertOk()->assertJsonPath('can_view_bcc', false)
        ->assertJsonPath('recipients.to.total', 1)->assertJsonPath('recipients.cc.total', 1)->json();
    expect($detail['recipients'])->not->toHaveKey('bcc');
    expect(json_encode($detail))->not->toContain('hidden@example.test', 'copy@example.test', 'first@example.test');
    $this->getJson($base.'/'.$id.'/recipients/bcc')->assertNotFound();
    $this->postJson($base.'/'.$id.'/bcc', ['current_password' => 'synthetic-recipient-password'])->assertForbidden();
    $toId = $detail['recipients']['to']['data'][0]['id'];
    $bccId = DB::table('mail_delivery_recipients')->where('delivery_id', $id)->where('kind', 'bcc')->value('id');
    $this->postJson($base.'/'.$id.'/recipients/'.$toId.'/reveal', ['reason' => 'Diagnostic test'])->assertUnprocessable();
    $this->withSession(mailMonitorSession($actor, true))->postJson($base.'/'.$id.'/recipients/'.$toId.'/reveal', ['current_password' => 'wrong'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
    expect(DB::table('mail_delivery_access_events')->count())->toBe(0);
    $this->withSession(mailMonitorSession($actor, true))->postJson($base.'/'.$id.'/recipients/'.$bccId.'/reveal', ['current_password' => 'synthetic-recipient-password'])->assertNotFound();
    $this->withSession(mailMonitorSession($actor, true))->postJson($base.'/'.$id.'/recipients/'.$toId.'/reveal', ['current_password' => 'synthetic-recipient-password'])->assertOk()->assertJsonPath('address', 'first@example.test');
    $audit = DB::table('mail_delivery_access_events')->first();
    expect($audit->action)->toBe('recipient_revealed')->and(Crypt::decryptString($audit->encrypted_reason))->toBe('Reviewed recipient address')
        ->and($audit->encrypted_reason)->not->toContain('synthetic-recipient-password');
    $actor->givePermissionTo(Permission::BCC);
    $this->actingAs($actor->fresh(), 'web')->withSession(mailMonitorSession($actor, true))->postJson($base.'/'.$id.'/bcc', ['current_password' => 'synthetic-recipient-password'])->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $bccId);
    $this->postJson($base.'/'.$id.'/recipients/'.$bccId.'/reveal', ['current_password' => 'synthetic-recipient-password'])->assertOk()->assertJsonPath('address', 'hidden@example.test');
    $this->postJson($base.'/'.$id.'/bcc', ['current_password' => 'wrong'])->assertUnprocessable();
    $this->postJson($base.'/'.$id.'/bcc', ['current_password' => 'synthetic-recipient-password', 'reason' => 'old input'])->assertUnprocessable();
    $this->getJson($base)->assertOk()->assertJsonPath('data.0.recipient_count', 2);
    config(['mail.default' => 'log']);
    $this->getJson('/api/v1/navigation')->assertOk()->assertJsonMissing(['route_key' => 'email-delivery']);
    $this->getJson($base)->assertNotFound();
    $this->getJson($base.'/'.$id)->assertNotFound();
    expect(DB::table('mail_deliveries')->where('id', $id)->exists())->toBeTrue();
});

it('reissues an eligible invitation as a new audited generation, never replays an uncertain delivery', function (MailDeliveryOutcome $outcome, string $action): void {
    Queue::fake();
    $actor = mailMonitorActor(['users.view', 'users.invitations.manage', Permission::VIEW, Permission::DETAIL, Permission::RETRY, Permission::RESEND]);
    $recipient = User::factory()->create();
    $role = Role::create(['name' => 'Mail fixture role', 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($role->name), 'version' => 1]);
    $role->syncPermissions([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor, true));
    $invite = $this->postJson('/api/v1/users/invitations', [
        'recipient_id' => (string) $recipient->id, 'role_id' => (string) $role->id, 'role_definition_version' => 1,
        'delivery_method' => 'email_link', 'expires_in_hours' => 72,
    ])->assertCreated()->json('invitation.id');
    $row = DB::table('invitations')->where('id', $invite)->first();
    $id = DB::table('mail_deliveries')->where('source_reference', $invite)->value('id');
    $ledger = app(MailDeliveryLedger::class);
    $attempt = $ledger->claim($id);
    $ledger->finish($id, $attempt, $outcome);
    $base = '/api/v1/operations/email-delivery/'.$id;
    $this->getJson($base)->assertOk()->assertJsonPath('can_resend', $action === 'resend')->assertJsonPath('can_retry', $action === 'retry');
    $this->postJson($base.'/'.$action, ['reason' => 'Recipient requested reissue'])->assertStatus(423);
    $next = $this->withSession(mailMonitorSession($actor, true))->postJson($base.'/'.$action, ['reason' => 'Recipient requested reissue'])->assertStatus(202)->json('id');
    expect($next)->not->toBe($id);
    $current = DB::table('invitations')->where('id', $invite)->first();
    expect((int) $current->generation)->toBe(2)->and($current->expires_at)->toBe($row->expires_at)->and($current->token_digest)->not->toBe($row->token_digest);
    $this->assertDatabaseHas('mail_delivery_access_events', ['delivery_id' => $id, 'action' => $action === 'resend' ? 'resent' : 'retried']);
    Queue::assertPushed(SendPortalInvitation::class, 2);
    $this->getJson($base)->assertOk()->assertJsonPath('can_resend', false)->assertJsonPath('can_retry', false);
    $attempt = $ledger->claim($next);
    $ledger->finish($next, $attempt, MailDeliveryOutcome::Uncertain);
    $this->getJson('/api/v1/operations/email-delivery/'.$next)->assertOk()->assertJsonPath('can_retry', false)->assertJsonPath('can_resend', false);
    $this->withSession(mailMonitorSession($actor, true))->postJson('/api/v1/operations/email-delivery/'.$next.'/retry', ['reason' => 'Try again'])->assertConflict();
    Queue::assertPushed(SendPortalInvitation::class, 2);
})->with([
    'accepted resend' => [MailDeliveryOutcome::Accepted, 'resend'],
    'known failure retry' => [MailDeliveryOutcome::Failed, 'retry'],
]);

it('opens redacted preview without password or reason and audits only authorized access', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'private@example.test']], requestedAt: now());
    DB::table('mail_deliveries')->where('id', $id)->update([
        'preview_html' => Crypt::encryptString('<html>Redacted preview</html>'),
        'preview_text' => Crypt::encryptString('Private link hidden'),
    ]);
    $actor = mailMonitorActor([Permission::VIEW, Permission::DETAIL]);
    $actor->forceFill(['password' => Hash::make('synthetic-preview-password')])->save();
    $base = '/api/v1/operations/email-delivery/'.$id;
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor, true));
    $details = $this->getJson($base)->assertOk()->assertJsonPath('preview_available', true)->json();
    expect($details)->not->toHaveKey('preview')->and(json_encode($details))->not->toContain('Redacted preview', 'Private link hidden', 'private@example.test');
    $this->getJson($base.'/preview')->assertStatus(405);
    $this->postJson($base.'/preview', ['current_password' => 'wrong'])->assertUnprocessable();
    $this->postJson($base.'/preview', ['current_password' => 'synthetic-preview-password', 'reason' => 'not needed'])->assertUnprocessable();
    expect(DB::table('mail_delivery_access_events')->count())->toBe(0);
    $this->withSession(mailMonitorSession($actor))->postJson($base.'/preview', [])->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('text', 'Private link hidden');
    $audit = DB::table('mail_delivery_access_events')->sole();
    expect($audit->action)->toBe('preview_viewed')->and(Crypt::decryptString($audit->encrypted_reason))->toBe('Reviewed redacted message preview')->and($audit->encrypted_reason)->not->toContain('synthetic-preview-password');
});

it('does not expose expired preview or accept preview requests without detail authority', function (): void {
    $id = app(MailDeliveryLedger::class)->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'private@example.test']]);
    DB::table('mail_deliveries')->where('id', $id)->update(['preview_html' => Crypt::encryptString('redacted'), 'preview_text' => Crypt::encryptString('redacted'), 'preview_expires_at' => now()->subSecond()]);
    $actor = mailMonitorActor([Permission::VIEW]);
    $actor->forceFill(['password' => Hash::make('synthetic-preview-password')])->save();
    $base = '/api/v1/operations/email-delivery/'.$id;
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor, true));
    $this->postJson($base.'/preview', [])->assertForbidden();
    $actor->givePermissionTo(Permission::DETAIL);
    $this->actingAs($actor->fresh(), 'web')->withSession(mailMonitorSession($actor));
    $this->getJson($base)->assertOk()->assertJsonPath('preview_available', false);
    $this->postJson($base.'/preview', [])->assertNotFound();
    expect(DB::table('mail_delivery_access_events')->count())->toBe(0);
});

it('projects recorded chronological history without inventing old request timestamps or transport attempts', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $requestedAt = now()->subMinutes(2);
    $id = $ledger->queue(MailDeliverySource::Reset, [['kind' => 'to', 'address' => 'private@example.test']], requestedAt: $requestedAt);
    $this->travel(1)->seconds();
    $attempt = $ledger->claim($id);
    $this->travel(2)->seconds();
    $ledger->finish($id, $attempt, MailDeliveryOutcome::Uncertain);
    $legacy = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'legacy@example.test']]);
    DB::table('mail_deliveries')->where('id', $legacy)->update(['claim_by' => now()->subSecond()]);
    $ledger->recoverInterrupted();
    $actor = mailMonitorActor([Permission::VIEW, Permission::DETAIL]);
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor));
    $base = '/api/v1/operations/email-delivery/';
    $history = $this->getJson($base.$id)->assertOk()->assertJsonPath('history.0.at', $requestedAt->toIso8601String())->json('history');
    expect(array_column($history, 'event'))->toBe(['requested', 'queued', 'processing', 'uncertain'])->and($history[3]['failure_code'])->toBe('acceptance_unknown')->and($history[3]['attempt'])->toBe(1);
    expect(array_column($history, 'at'))->toBe(collect(array_column($history, 'at'))->sort()->values()->all());
    $history = $this->getJson($base.$legacy)->assertOk()->assertJsonPath('history.0.at', null)->json('history');
    expect(array_column($history, 'event'))->toBe(['requested', 'queued', 'skipped'])->and($history[2]['failure_code'])->toBe('queue_expired')->and($history[2]['attempt'])->toBeNull();
});

it('aggregates all authorized filtered deliveries across pages without exposing recipient identities', function (): void {
    $this->travelTo(now('UTC')->startOfDay()->addHours(12));
    $ledger = app(MailDeliveryLedger::class);
    $make = fn (MailDeliverySource $source = MailDeliverySource::Verify, string $kind = 'to') => $ledger->queue($source, [['kind' => $kind, 'address' => 'metrics@example.test']]);
    $accepted = $make();
    $ledger->finish($accepted, $ledger->claim($accepted), MailDeliveryOutcome::Accepted);
    $failed = $make();
    $ledger->finish($failed, $ledger->claim($failed), MailDeliveryOutcome::Failed);
    $uncertain = $make();
    $ledger->finish($uncertain, $ledger->claim($uncertain), MailDeliveryOutcome::Uncertain);
    $skipped = $make();
    $ledger->finish($skipped, $ledger->claim($skipped), MailDeliveryOutcome::Skipped);
    $make();
    $processing = $make(MailDeliverySource::Announcement);
    $ledger->claim($processing);
    $make(MailDeliverySource::Announcement);
    // BCC-only, expired and out-of-window records must not be counted.
    $make(MailDeliverySource::Verify, 'bcc');
    $expired = $make();
    DB::table('mail_deliveries')->where('id', $expired)->update(['expires_at' => now()->subSecond()]);
    $old = $make();
    DB::table('mail_deliveries')->where('id', $old)->update(['created_at' => now()->subDays(8)]);
    $base = '/api/v1/operations/email-delivery';
    $denied = mailMonitorActor([]);
    $this->actingAs($denied, 'web')->withSession(mailMonitorSession($denied))->getJson($base)->assertForbidden();
    $actor = mailMonitorActor([Permission::VIEW]);
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor));
    $today = now('UTC')->toDateString();
    $query = '?from='.$today.'&to='.$today.'&per_page=5';
    $expected = ['total' => 7, 'accepted' => 1, 'pending' => 3, 'failed' => 1, 'uncertain' => 1, 'skipped' => 1];
    $list = $this->getJson($base.$query)->assertOk()->assertJsonCount(5, 'data')->assertJsonPath('total', 7)->assertJsonPath('stats', $expected)->json();
    expect(json_encode($list))->not->toContain('metrics@example.test');
    $this->getJson($base.$query.'&page=2')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('stats', $expected);
    $this->getJson($base.$query.'&source=announcement')->assertOk()->assertJsonPath('stats', ['total' => 2, 'accepted' => 0, 'pending' => 2, 'failed' => 0, 'uncertain' => 0, 'skipped' => 0]);
    $this->getJson($base.$query.'&state=accepted')->assertOk()->assertJsonPath('stats', ['total' => 1, 'accepted' => 1, 'pending' => 0, 'failed' => 0, 'uncertain' => 0, 'skipped' => 0]);
    $this->getJson($base.$query.'&search='.$accepted)->assertOk()->assertJsonPath('stats', ['total' => 1, 'accepted' => 1, 'pending' => 0, 'failed' => 0, 'uncertain' => 0, 'skipped' => 0]);
    $this->getJson($base.$query.'&search=not-present')->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('stats', ['total' => 0, 'accepted' => 0, 'pending' => 0, 'failed' => 0, 'uncertain' => 0, 'skipped' => 0]);
    $date = now('UTC')->subDays(8)->toDateString();
    $this->getJson($base.'?from='.$date.'&to='.$date)->assertOk()->assertJsonPath('stats.total', 1);
    $this->travelBack();
});

it('preserves capability and authority checks before list and recipient validation', function (): void {
    $base = '/api/v1/operations/email-delivery';
    $id = (string) Str::uuid7();
    $denied = mailMonitorActor([]);
    $this->actingAs($denied, 'web')->withSession(mailMonitorSession($denied));
    $this->getJson($base.'?page=0')->assertForbidden();
    $this->getJson($base.'/'.$id.'/recipients/to?page=0')->assertForbidden();
    $this->postJson($base.'/'.$id.'/bcc', ['current_password' => ''])->assertForbidden();
    $actor = mailMonitorActor([Permission::VIEW, Permission::DETAIL]);
    $this->actingAs($actor, 'web')->withSession(mailMonitorSession($actor));
    $this->getJson($base.'?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
    $this->getJson($base.'/'.$id.'/recipients/to?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
    $this->getJson($base.'/'.$id.'/recipients/to')->assertNotFound();
    $this->getJson($base.'/'.$id.'/recipients/bcc?page=0')->assertNotFound();
    config(['mail.default' => 'log']);
    $this->getJson($base.'?page=0')->assertNotFound();
    $this->getJson($base.'/'.$id.'/recipients/to?page=0')->assertNotFound();
    expect(DB::table('mail_delivery_access_events')->count())->toBe(0);
});

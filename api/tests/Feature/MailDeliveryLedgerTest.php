<?php

use App\Enums\Mail\MailDeliveryOutcome;
use App\Enums\Mail\MailDeliverySource;
use App\Models\MailDelivery;
use App\Models\MailDeliveryAttempt;
use App\Models\MailDeliveryRecipient;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\MailDeliveryTransport;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Mail\SentMessage;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mime\Email;

beforeEach(function (): void {
    config(['canonical_qa.original_connection' => DB::getDefaultConnection()]);
    config(['database.connections.mail_ledger_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true]]);
    DB::setDefaultConnection('mail_ledger_test');
    Schema::clearResolvedInstance('db.schema');
    expect(Artisan::call('migrate', ['--database' => 'mail_ledger_test', '--force' => true]))->toBe(0);
});

afterEach(function (): void {
    DB::purge('mail_ledger_test');
    DB::setDefaultConnection(config('canonical_qa.original_connection'));
    Schema::clearResolvedInstance('db.schema');
});

test('queues exact source and recipient roles with encrypted address data', function (): void {
    $id = app(MailDeliveryLedger::class)->queue(MailDeliverySource::Invitation, [
        ['kind' => 'to', 'address' => 'recipient@example.test'],
        ['kind' => 'cc', 'address' => 'cc@example.test'],
        ['kind' => 'bcc', 'address' => 'bcc@example.test'],
    ]);
    $rows = DB::table('mail_delivery_recipients')->where('delivery_id', $id)->get()->keyBy('kind');
    expect($rows)->toHaveCount(3)
        ->and($rows['to']->encrypted_address)->not->toContain('recipient@example.test')
        ->and(Crypt::decryptString($rows['to']->encrypted_address))->toBe('recipient@example.test')
        ->and($rows['bcc']->masked_address)->not->toContain('example.test');
});

test('rejects ambiguity and rolls back queue with source transaction', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    expect(fn () => $ledger->queue(MailDeliverySource::Verify, [
        ['kind' => 'invalid', 'address' => 'recipient@example.test'],
    ]))->toThrow(InvalidArgumentException::class);
    expect(fn () => $ledger->queue(MailDeliverySource::Verify, [
        ['kind' => 'to', 'address' => 'recipient@example.test'],
        ['kind' => 'bcc', 'address' => 'RECIPIENT@example.test'],
    ]))->toThrow(InvalidArgumentException::class);
    DB::beginTransaction();
    $id = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    expect(fn () => $ledger->claim($id))->toThrow(LogicException::class);
    DB::rollBack();
    expect(DB::table('mail_deliveries')->count())->toBe(0);
});

test('claims once and records relay acceptance only for exact attempt', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::ChangedEmail, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $attempt = $ledger->claim($id);
    expect($attempt)->toBeString()->and($ledger->claim($id))->toBeNull()
        ->and($ledger->finish($id, (string) Str::uuid7(), MailDeliveryOutcome::Accepted))->toBeFalse()
        ->and($ledger->finish($id, $attempt, MailDeliveryOutcome::Accepted))->toBeTrue()
        ->and($ledger->finish($id, $attempt, MailDeliveryOutcome::Failed))->toBeFalse()
        ->and(DB::table('mail_delivery_attempts')->count())->toBe(1)
        ->and(DB::table('mail_deliveries')->where('id', $id)->value('state'))->toBe('accepted');
});

test('lost worker becomes uncertain, never eligible for blind retry', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::Reset, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $attempt = $ledger->claim($id);
    DB::table('mail_delivery_attempts')->where('id', $attempt)->update(['started_at' => now()->subMinutes(6)]);
    expect($ledger->recoverInterrupted())->toBe(1)
        ->and($ledger->recoverInterrupted())->toBe(0)
        ->and($ledger->claim($id))->toBeNull()
        ->and($ledger->finish($id, $attempt, MailDeliveryOutcome::Accepted))->toBeFalse()
        ->and(DB::table('mail_deliveries')->where('id', $id)->value('state'))->toBe('uncertain');
});

test('purges recipient snapshot then expired metadata without retaining raw content', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::PendingEmail, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $attempt = $ledger->claim($id);
    $ledger->finish($id, $attempt, MailDeliveryOutcome::Failed);
    $this->travel(31)->days();
    $ledger->purgeExpired();
    expect(DB::table('mail_delivery_recipients')->where('delivery_id', $id)->value('encrypted_address'))->toBeNull()
        ->and(DB::table('mail_deliveries')->where('id', $id)->exists())->toBeTrue();
    $this->travel(61)->days();
    $ledger->purgeExpired();
    expect(DB::table('mail_deliveries')->count())->toBe(0)
        ->and(DB::table('mail_delivery_recipients')->count())->toBe(0)
        ->and(DB::table('mail_delivery_attempts')->count())->toBe(0);
});

test('transport guard blocks unclaimed or changed recipients and records sanitized failure', function (): void {
    config(['mail.default' => 'array']);
    $ledger = app(MailDeliveryLedger::class);
    $transport = app(MailDeliveryTransport::class);
    $event = new MessageSending(
        (new Email)->to('other@example.test'),
        ['mailer' => 'array'],
    );
    expect(fn () => $transport->beforeSend($event))->toThrow(RuntimeException::class);
    $id = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    expect($transport->run($id, fn () => $transport->beforeSend($event)))->toBe(MailDeliveryOutcome::Failed)
        ->and(DB::table('mail_deliveries')->where('id', $id)->value('failure_code'))->toBe('pre_transport_failure')
        ->and($transport->run($id, fn () => throw new RuntimeException('must never execute')))->toBeNull();
});

/** @return array<string,mixed> */
function ledgerPreviewData(string $source): array
{
    return [
        'portal_delivery_source' => $source, 'appName' => 'Synthetic Portal', 'logoBytes' => null, 'locale' => 'en',
        'title' => 'Synthetic mail', 'body' => 'Review the request.', 'action' => 'Review request',
        'actionUrl' => 'https://portal.example.test/private?token=synthetic-secret', 'expiry' => 'Expires soon.',
        'guidance' => 'Ignore this email if unexpected.', 'fallback' => 'Fallback link', 'copyright' => 'Synthetic copyright',
    ];
}

test('transport ambiguity after entering mailer is never classified as known failure', function (): void {
    config(['mail.default' => 'array']);
    $ledger = app(MailDeliveryLedger::class);
    $transport = app(MailDeliveryTransport::class);
    $id = $ledger->queue(MailDeliverySource::Reset, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $event = new MessageSending(
        (new Email)->to('recipient@example.test')->subject('Synthetic subject'),
        ['mailer' => 'array', ...ledgerPreviewData('reset')],
    );
    expect($transport->run($id, function () use ($transport, $event): void {
        $transport->beforeSend($event);
        throw new RuntimeException('synthetic ambiguous result');
    }))->toBe(MailDeliveryOutcome::Uncertain)
        ->and(DB::table('mail_deliveries')->where('id', $id)->value('failure_code'))->toBe('acceptance_unknown');
});

test('real native Laravel array transport records acceptance and actual inert HTML and plain text', function (): void {
    config(['mail.default' => 'array', 'mail.from.address' => 'portal@example.test']);
    $ledger = app(MailDeliveryLedger::class);
    $transport = app(MailDeliveryTransport::class);
    $id = $ledger->queue(MailDeliverySource::Invitation, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $data = ledgerPreviewData('invitation');
    $data['logoBytes'] = file_get_contents(resource_path('images/portal-mail-logo.png'));
    expect($transport->run($id, fn () => Mail::send(
        ['html' => 'mail.portal', 'text' => 'mail.portal-text'], $data,
        fn ($message) => $message->to('recipient@example.test')->subject('Synthetic subject'),
    )))->toBe(MailDeliveryOutcome::Accepted);
    $row = DB::table('mail_deliveries')->where('id', $id)->first();
    $html = Crypt::decryptString($row->preview_html);
    $text = Crypt::decryptString($row->preview_text);
    expect($row->subject)->toBe('Synthetic subject')
        ->and($row->state)->toBe('accepted')
        ->and($html)->toContain('max-width:560px', 'aria-disabled="true"', 'data:image/png;base64,', '[Private link hidden]')
        ->and($html)->not->toContain('synthetic-secret', 'href=', '<script', '<a ', 'https://portal.example.test')
        ->and($text)->toContain('[Private link hidden]')
        ->and($text)->not->toContain('synthetic-secret');
    expect(fn () => Mail::raw('unclaimed', fn ($message) => $message->to('recipient@example.test')))
        ->toThrow(RuntimeException::class, 'A claimed mail delivery intent is required.');
});

test('native sent event can match a cloned SMTP message without retaining raw content', function (): void {
    config(['mail.default' => 'array']);
    $ledger = app(MailDeliveryLedger::class);
    $transport = app(MailDeliveryTransport::class);
    $id = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $event = new MessageSending(
        (new Email)->from('portal@example.test')->to('recipient@example.test')->subject('Synthetic subject')->text('Synthetic body'),
        ['mailer' => 'array', ...ledgerPreviewData('verify')],
    );
    expect($transport->run($id, function () use ($transport, $event): void {
        $transport->beforeSend($event);
        $cloned = clone $event->message;
        $sent = new Symfony\Component\Mailer\SentMessage($cloned, Envelope::create($cloned));
        $transport->afterSend(new MessageSent(new SentMessage($sent), ['mailer' => 'array']));
    }))->toBe(MailDeliveryOutcome::Accepted);
});

test('expired queued intents never start transport even if a delayed worker wakes', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'recipient@example.test']]);
    $this->travel(25)->hours();
    expect($ledger->claim($id))->toBeNull();
    $ledger->recoverInterrupted();
    expect(DB::table('mail_deliveries')->where('id', $id)->value('state'))->toBe('skipped')
        ->and(DB::table('mail_deliveries')->where('id', $id)->value('failure_code'))->toBe('queue_expired')
        ->and(DB::table('mail_delivery_attempts')->count())->toBe(0);
});

test('canonical mail ledger preserves unknown request times and records explicit original request times', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $legacy = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'legacy@example.test']]);
    $requested = now()->subMinute();
    $id = $ledger->queue(MailDeliverySource::Verify, [['kind' => 'to', 'address' => 'current@example.test']], requestedAt: $requested);
    expect(DB::table('mail_deliveries')->where('id', $legacy)->value('requested_at'))->toBeNull();
    expect(Carbon::parse(DB::table('mail_deliveries')->where('id', $id)->value('requested_at'))->timestamp)->toBe($requested->timestamp);
});

test('keeps delivery ownership, retention and explicit projections separate from encrypted recipients and preview', function (): void {
    $ledger = app(MailDeliveryLedger::class);
    $id = $ledger->queue(MailDeliverySource::Invitation, [
        ['kind' => 'to', 'address' => 'public-fixture@example.test'],
        ['kind' => 'bcc', 'address' => 'private-fixture@example.test'],
    ]);
    $hidden = $ledger->queue(MailDeliverySource::Verify, [
        ['kind' => 'bcc', 'address' => 'bcc-only@example.test'],
    ]);
    $expired = $ledger->queue(MailDeliverySource::Verify, [
        ['kind' => 'to', 'address' => 'expired-fixture@example.test'],
    ]);
    $attempt = $ledger->claim($id);
    $ledger->finish($id, $attempt, MailDeliveryOutcome::Accepted);
    $ciphertext = Crypt::encryptString('redacted preview fixture');
    DB::table('mail_deliveries')->where('id', $id)->update([
        'preview_html' => $ciphertext, 'preview_text' => $ciphertext,
    ]);
    DB::table('mail_deliveries')->where('id', $expired)->update(['expires_at' => now()->subSecond()]);

    $model = MailDelivery::query()->monitorVisible()->with(['recipients', 'attempts'])->findOrFail($id);
    expect(MailDelivery::query()->monitorVisible()->whereKey($hidden)->exists())->toBeFalse()
        ->and(MailDelivery::query()->monitorVisible()->whereKey($expired)->exists())->toBeFalse()
        ->and($model->getAttribute('preview_html'))->toBe($ciphertext)
        ->and($model->previewAvailable())->toBeTrue()
        ->and($model->monitorSummary()['attempt_count'])->toBe(1)
        ->and(array_intersect(array_keys($model->toArray()), ['preview_html', 'preview_text', 'recipients', 'attempts', 'account_id', 'source_reference']))->toBe([]);
    expect($model->recipients()->toAndCc()->count())->toBe(1)
        ->and($model->recipients()->count())->toBe(2);

    $recipient = MailDeliveryRecipient::query()->where('delivery_id', $id)->where('kind', 'bcc')->firstOrFail();
    expect($recipient->delivery()->firstOrFail()->getKey())->toBe($id)
        ->and(Crypt::decryptString($recipient->encrypted_address))->toBe('private-fixture@example.test')
        ->and($recipient->toArray())->toBe([])
        ->and(array_keys($recipient->maskedProjection()))->toBe(['id', 'masked_address']);
    $record = MailDeliveryAttempt::query()->where('delivery_id', $id)->firstOrFail();
    expect($record->delivery()->firstOrFail()->getKey())->toBe($id)
        ->and($record->monitorProjection()['number'])->toBe(1)
        ->and($record->monitorProjection()['state'])->toBe('accepted')
        ->and($record->load('delivery')->toArray())->not->toHaveKey('delivery');
});

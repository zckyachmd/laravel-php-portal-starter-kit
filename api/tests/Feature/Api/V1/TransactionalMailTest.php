<?php

use App\Services\Mail\TransactionalMail;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Event;
use Symfony\Component\Mime\Email;

function productionMailConfiguration(): void
{
    app()->instance('env', 'production');
    config([
        'mail.default' => 'smtp',
        'mail.mailers.smtp.host' => 'smtp.example.test',
        'mail.mailers.smtp.port' => 587,
        'mail.mailers.smtp.scheme' => 'smtp',
        'mail.mailers.smtp.require_tls' => true,
        'mail.mailers.smtp.verify_peer' => true,
        'mail.mailers.smtp.timeout' => 10,
        'mail.mailers.smtp.url' => null,
        'mail.from.address' => 'portal@example.test',
        'queue.default' => 'database',
        'queue.connections.database.retry_after' => 90,
    ]);
}

it('rejects production fallback mailers and an explicitly named unsafe delivery before the transport runs', function (): void {
    productionMailConfiguration();
    try {
        $mail = app(TransactionalMail::class);
        expect($mail->available())->toBeTrue();
        foreach (['log', 'array', 'failover', 'roundrobin'] as $mailer) {
            config(['mail.default' => $mailer]);
            expect($mail->available())->toBeFalse();
            expect(fn () => Event::dispatch(new MessageSending(new Email, ['mailer' => $mailer])))
                ->toThrow(RuntimeException::class, 'Email delivery is temporarily unavailable.');
        }
        config(['mail.default' => 'smtp']);
        expect(fn () => Event::dispatch(new MessageSending(new Email, ['mailer' => 'smtp'])))
            ->toThrow(RuntimeException::class, 'A claimed mail delivery intent is required.');
        expect(fn () => Event::dispatch(new MessageSending(new Email, ['mailer' => 'log'])))
            ->toThrow(RuntimeException::class, 'Email delivery is temporarily unavailable.');
    } finally {
        app()->instance('env', 'testing');
    }
});

it('rejects invalid production SMTP or queue capability without probing a network', function (string $key, mixed $value): void {
    productionMailConfiguration();
    try {
        config([$key => $value]);
        expect(app(TransactionalMail::class)->available())->toBeFalse();
    } finally {
        app()->instance('env', 'testing');
    }
})->with([
    ['mail.mailers.smtp.host', ''],
    ['mail.mailers.smtp.port', 0],
    ['mail.mailers.smtp.timeout', 11],
    ['mail.mailers.smtp.require_tls', false],
    ['mail.mailers.smtp.verify_peer', false],
    ['mail.mailers.smtp.url', 'smtp://unknown.example.test'],
    ['mail.from.address', 'invalid'],
    ['queue.default', 'sync'],
    ['queue.connections.database.retry_after', 30],
]);

it('preserves the real test array and bounded local Mailpit capability without permitting log', function (): void {
    config(['mail.default' => 'array']);
    $mail = app(TransactionalMail::class);
    expect($mail->available())->toBeTrue()->and($mail->available(allowTestTransport: false))->toBeFalse();
    app()->instance('env', 'local');
    try {
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => 'mailpit', 'mail.mailers.smtp.port' => 1025,
            'mail.mailers.smtp.timeout' => 10, 'mail.mailers.smtp.require_tls' => false, 'mail.mailers.smtp.url' => null,
            'mail.from.address' => 'portal@example.test', 'queue.default' => 'sync']);
        expect($mail->available())->toBeTrue();
        config(['mail.default' => 'log']);
        expect($mail->available())->toBeFalse();
    } finally {
        app()->instance('env', 'testing');
    }
});

<?php

use App\Enums\Mail\MailDeliverySource;
use App\Models\User;
use App\Notifications\AccountEmailChanged;
use App\Notifications\QueuedVerifyEmail;
use App\Notifications\VerifyPendingEmailChange;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\MailDeliveryTransport;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Symfony\Component\Mime\Email;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

function portalMailMessages(User $user): array
{
    $transport = Mail::mailer('array')->getSymfonyTransport();
    expect($transport)->toBeInstanceOf(ArrayTransport::class);
    $transport->flush();
    $ledger = app(MailDeliveryLedger::class);
    $user->forceFill([
        'email_verified_at' => null,
        'pending_email' => 'new-address@example.test',
        'pending_email_nonce' => 'synthetic-nonce',
        'pending_email_expires_at' => now()->addMinutes(53),
    ])->save();
    $intent = fn (MailDeliverySource $source, string $address): string => $ledger->queue(
        $source, [['kind' => 'to', 'address' => $address]], accountId: (string) $user->getKey(),
    );
    $user->notifyNow(new QueuedVerifyEmail($intent(MailDeliverySource::Verify, $user->email)));
    app(MailDeliveryTransport::class)->run($intent(MailDeliverySource::Reset, $user->email), fn () => $user->notifyNow(new ResetPassword('synthetic-preview-token')));
    Notification::route('mail', 'new-address@example.test')->notifyNow(new VerifyPendingEmailChange(
        'https://portal.example.test/api/v1/account/email/verify/sample?expires=1700000000&signature=synthetic',
        (string) $user->getKey(),
        53,
        $intent(MailDeliverySource::PendingEmail, 'new-address@example.test'),
        hash_hmac('sha256', $user->getKey().'|'.$user->pending_email.'|'.$user->pending_email_nonce, (string) config('app.key')),
    ));
    Notification::route('mail', 'old-address@example.test')->notifyNow(new AccountEmailChanged((string) $user->getKey(), $intent(MailDeliverySource::ChangedEmail, 'old-address@example.test')));

    return $transport->messages()->map(fn ($sent) => $sent->getOriginalMessage())->all();
}

it('renders the four existing mails in effective recipient locale with exact native links and no footer Help', function (bool $locked, string $locale, array $subjects): void {
    config(['app.url' => 'https://portal.example.test', 'auth.verification.expire' => 37, 'auth.passwords.users.expire' => 41, 'mail.default' => 'array']);
    $user = User::factory()->create(['email' => 'recipient@example.test']);
    $user->preferences()->create(['locale' => 'id']);
    setRuntimeApplicationFixture([
        'name' => 'Example <Portal>',
        'default_locale' => 'en',
        'locale_locked' => $locked,
    ]);
    $messages = portalMailMessages($user);
    expect($messages)->toHaveCount(4);
    foreach ($messages as $index => $message) {
        expect($message)->toBeInstanceOf(Email::class);
        expect($message->getSubject())->toBe($subjects[$index]);
        $html = $message->getHtmlBody();
        $text = $message->getTextBody();
        expect($html)->toContain('lang="'.$locale.'"', 'Example &lt;Portal&gt;', 'cid:', 'max-width:560px')
            ->not->toContain('Example <Portal>', 'href="/help"', '/help"', 'data:image/', '<svg', 'https://portal.example.invalid');
        expect($text)->toContain('Example <Portal>');
        expect($message->getAttachments())->toHaveCount(1);
        expect($message->getAttachments()[0]->getMediaSubtype())->toBe('png');
        expect($message->getAttachments()[0]->getDisposition())->toBe('inline');
        if ($index < 3) {
            preg_match('/href="([^"]+)" class="link"/', $html, $match);
            expect($match)->toHaveCount(2);
            $url = html_entity_decode($match[1], ENT_QUOTES);
            expect($text)->toContain($url);
            expect(substr_count($html, 'href="'.e($url).'"'))->toBe(2);
            expect($url)->toStartWith('https://portal.example.test/');
            expect($html)->toContain((string) [37, 41, 53][$index]);
        } else {
            expect($html)->not->toContain('class="cta-link"', 'class="fallback content-pad"', 'new-address@example.test');
            expect($text)->not->toContain('new-address@example.test', 'synthetic-preview-token');
        }
    }
    expect($messages[0]->getHtmlBody())->toContain('/api/v1/auth/email/verify/');
    expect($messages[1]->getHtmlBody())->toContain('/reset-password?token=synthetic-preview-token');
    expect($messages[2]->getTo()[0]->getAddress())->toBe('new-address@example.test');
    expect($messages[3]->getTo()[0]->getAddress())->toBe('old-address@example.test');
})->with([
    'personal Indonesian' => [false, 'id', ['Verifikasi alamat email Anda', 'Atur ulang kata sandi Anda', 'Konfirmasi alamat email baru Anda', 'Email akun Anda telah diubah']],
    'locked English' => [true, 'en', ['Verify your email address', 'Reset your password', 'Confirm your new email address', 'Your account email was changed']],
]);

it('uses the committed exact logo and app-default language when the account has no override', function (): void {
    config(['app.url' => 'https://portal.example.test', 'mail.default' => 'array']);
    $user = User::factory()->create();
    $canvas = imagecreatetruecolor(256, 256);
    imagefill($canvas, 0, 0, imagecolorallocate($canvas, 35, 48, 72));
    ob_start();
    imagepng($canvas);
    $png = ob_get_clean();
    setRuntimeApplicationFixture([
        'default_locale' => 'id',
        'logo_revision' => (string) Str::uuid(),
        'logo_image' => base64_encode($png),
    ]);
    $messages = portalMailMessages($user);
    foreach ($messages as $message) {
        expect($message->getHtmlBody())->toContain('lang="id"');
        expect($message->getAttachments()[0]->getBody())->toBe($png);
    }
});

<?php

namespace App\Services\Mail;

use App\Models\User;
use App\Models\UserPreference;
use App\Services\Settings\ApplicationBranding;
use App\Services\Settings\ApplicationSettings;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\Lang;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

final class PortalMail
{
    public function __construct(
        private readonly ApplicationSettings $settings,
        private readonly ApplicationBranding $branding,
    ) {}

    public function verify(User $user, string $url): MailMessage
    {
        return $this->message('verify', (string) $user->getKey(), $url, (int) config('auth.verification.expire', 60));
    }

    public function reset(User $user, string $url): MailMessage
    {
        return $this->message('reset', (string) $user->getKey(), $url, (int) config('auth.passwords.'.config('auth.defaults.passwords').'.expire'));
    }

    public function assistedReset(User $user, string $url): MailMessage
    {
        return $this->message('assisted_reset', (string) $user->getKey(), $url, (int) config('auth.passwords.'.config('auth.defaults.passwords').'.expire'));
    }

    public function invitation(?User $user, string $url, int $minutes): MailMessage
    {
        return $this->message('invitation', $user === null ? null : (string) $user->getKey(), $url, $minutes);
    }

    public function pending(string $url, ?string $accountId, ?int $minutes): MailMessage
    {
        return $this->message('pending', $accountId, $url, $minutes);
    }

    public function announcement(User $user, string $url): MailMessage
    {
        return $this->message('announcement', (string) $user->getKey(), $url, credentialAction: false);
    }

    public function changed(?string $accountId): MailMessage
    {
        return $this->message('changed', $accountId);
    }

    private function message(string $type, ?string $accountId, ?string $url = null, ?int $minutes = null, bool $credentialAction = true): MailMessage
    {
        $settings = $this->settings->current();
        $personalLocale = $accountId !== null && ! $settings['locale_locked']
            ? UserPreference::query()->where('personal_present', true)->where('user_id', $accountId)->value('locale')
            : null;
        $locale = in_array($personalLocale, ['en', 'id'], true) ? $personalLocale : $settings['default_locale'];
        $subject = $this->line($type.'.subject', $locale);
        $body = $this->line($type.'.body', $locale);
        $guidance = $this->line($type.'.guidance', $locale);
        $action = $url !== null ? $this->line($type.'.action', $locale) : null;
        $expiry = $url !== null && $credentialAction
            ? ($minutes !== null && $minutes > 0
                ? $this->line('expiry', $locale, ['minutes' => $minutes])
                : $this->line('expiry_unknown', $locale))
            : null;

        $mail = (new MailMessage)->subject($subject)->line($body);
        if ($action !== null) {
            $mail->action($action, $url);
        }
        if ($expiry !== null) {
            $mail->line($expiry);
        }
        $mail->line($guidance);

        return $mail->view(['html' => 'mail.portal', 'text' => 'mail.portal-text'], [
            'portal_delivery_source' => $type,
            'appName' => $settings['name'],
            'logoBytes' => $this->logo($settings['brand']['logo']),
            'locale' => $locale,
            'title' => $this->line($type.'.title', $locale),
            'body' => $body,
            'action' => $action,
            'actionUrl' => $url,
            'expiry' => $expiry,
            'guidance' => $guidance,
            'fallback' => $this->line('fallback', $locale),
            'copyright' => $this->line('copyright', $locale, ['year' => now()->year, 'name' => $settings['name']]),
        ]);
    }

    /** @param array<string, int|string> $data */
    private function line(string $key, string $locale, array $data = []): string
    {
        $value = Lang::get('portal_mail.'.$key, $data, $locale);

        return is_string($value) ? $value : throw new \LogicException('Invalid transactional mail translation.');
    }

    private function logo(?string $revision): ?string
    {
        if ($revision !== null) {
            try {
                $image = $this->branding->image('logo', $revision);
                $size = @getimagesizefromstring($image['bytes']);
                if ($image['mime'] === 'image/png' && $size !== false && $size[0] === 256 && $size[1] === 256 && $size[2] === IMAGETYPE_PNG) {
                    return $image['bytes'];
                }
            } catch (NotFoundHttpException) {
                // A concurrently replaced revision falls back to the built-in mark.
            }
        }
        $path = resource_path('images/portal-mail-logo.png');
        $bytes = is_readable($path) ? file_get_contents($path) : false;

        return is_string($bytes) ? $bytes : null;
    }
}

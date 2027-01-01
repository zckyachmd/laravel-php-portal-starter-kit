<?php

namespace App\Services\Notifications\Push;

use App\Enums\Notifications\AccountNoticeType;
use App\Enums\Notifications\Push\NativeNoticeKind;
use App\Models\User;
use App\Services\Account\AccountPreferences;
use Throwable;

/** Provider-facing envelope: only a fixed category and supported locale, never private display content. */
final readonly class NativeNoticeContent
{
    public string $locale;

    public function __construct(public NativeNoticeKind $kind, string $locale)
    {
        $this->locale = $locale === 'id' ? 'id' : 'en';
    }

    public static function forAccount(User $user, AccountNoticeType $type): self
    {
        try {
            $locale = app(AccountPreferences::class)->effective($user)['locale'];
        } catch (Throwable) {
            $locale = 'en';
        }

        return new self(NativeNoticeKind::forNotice($type), $locale);
    }

    public function payload(): string
    {
        return json_encode(['version' => 2, 'kind' => $this->kind->value, 'locale' => $this->locale], JSON_THROW_ON_ERROR);
    }

    public function topic(): string
    {
        return 'portal-'.$this->kind->value;
    }

    public function ttl(): int
    {
        return $this->kind === NativeNoticeKind::Test ? 60 : 0;
    }
}

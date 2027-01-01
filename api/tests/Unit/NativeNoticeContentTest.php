<?php

use App\Enums\Notifications\AccountNoticeType;
use App\Enums\Notifications\Push\NativeNoticeKind;
use App\Services\Notifications\Push\NativeNoticeContent;

it('projects every existing notice to an allowlisted neutral native payload with locale only', function (): void {
    $expected = ['security', 'security', 'security', 'security', 'test', 'export', 'chat', 'announcement', 'security'];
    expect(array_map(fn (AccountNoticeType $type) => NativeNoticeKind::forNotice($type)->value, AccountNoticeType::cases()))->toBe($expected);
    foreach (AccountNoticeType::cases() as $type) {
        foreach (['en', 'id', '<untrusted>'] as $locale) {
            $content = new NativeNoticeContent(NativeNoticeKind::forNotice($type), $locale);
            $payload = json_decode($content->payload(), true, flags: JSON_THROW_ON_ERROR);
            expect($payload)->toBe(['version' => 2, 'kind' => NativeNoticeKind::forNotice($type)->value, 'locale' => $locale === 'id' ? 'id' : 'en'])
                ->and($content->topic())->toBe('portal-'.NativeNoticeKind::forNotice($type)->value)
                ->and($content->ttl())->toBe($type === AccountNoticeType::PushTest ? 60 : 0);
        }
    }
});

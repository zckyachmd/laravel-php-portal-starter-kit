<?php

namespace App\Enums\Notifications\Push;

use App\Enums\Notifications\AccountNoticeType;

enum NativeNoticeKind: string
{
    case Security = 'security';
    case Export = 'export';
    case Announcement = 'announcement';
    case Chat = 'chat';
    case Test = 'test';

    public static function forNotice(AccountNoticeType $type): self
    {
        return match ($type) {
            AccountNoticeType::AuthenticatorActivated,
            AccountNoticeType::RecoveryCodesReplaced,
            AccountNoticeType::AuthenticatorResetByAdmin,
            AccountNoticeType::PasskeysRemovedByAdmin,
            AccountNoticeType::PasswordChanged => self::Security,
            AccountNoticeType::ExportReady => self::Export,
            AccountNoticeType::NewsPublished => self::Announcement,
            AccountNoticeType::ChatMessage => self::Chat,
            AccountNoticeType::PushTest => self::Test,
        };
    }
}

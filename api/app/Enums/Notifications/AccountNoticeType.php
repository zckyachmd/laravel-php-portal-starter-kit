<?php

namespace App\Enums\Notifications;

enum AccountNoticeType: string
{
    case AuthenticatorActivated = 'account.authenticator_activated';
    case RecoveryCodesReplaced = 'account.recovery_codes_replaced';
    case AuthenticatorResetByAdmin = 'account.authenticator_reset_by_admin';
    case PasskeysRemovedByAdmin = 'account.passkeys_removed_by_admin';
    case PushTest = 'account.push_test';
    case ExportReady = 'account.export_ready';
    case ChatMessage = 'account.chat_message';
    case NewsPublished = 'account.news_published';
    case PasswordChanged = 'account.password_changed';
}

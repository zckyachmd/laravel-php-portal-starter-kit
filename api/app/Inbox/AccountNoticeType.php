<?php

namespace App\Inbox;

enum AccountNoticeType: string
{
    case AuthenticatorActivated = 'account.authenticator_activated';
    case RecoveryCodesReplaced = 'account.recovery_codes_replaced';
    case PasswordChanged = 'account.password_changed';
}

<?php

return [
    'invitation' => [
        'subject' => 'Invitation to access',
        'title' => 'You have an invitation',
        'body' => 'An authorized administrator has invited your existing account to receive additional access. Sign in as the intended recipient and review the offer before accepting.',
        'guidance' => 'Opening the invitation does not grant access. Ignore this message if you did not expect it.',
        'action' => 'Review invitation',
    ],
    'verify' => [
        'subject' => 'Verify your email address',
        'title' => 'Verify your email address',
        'body' => 'Confirm that this email address belongs to you. Once verified, you can continue the account setup.',
        'action' => 'Verify email address',
        'guidance' => 'If you did not create an account, you can ignore this email.',
    ],
    'reset' => [
        'subject' => 'Reset your password',
        'title' => 'Reset your password',
        'body' => 'We received a password reset request for your account. Use the secure link below to choose a new password.',
        'action' => 'Reset password',
        'guidance' => 'If you did not request a password reset, ignore this email. Your password will not change.',
    ],
    'assisted_reset' => [
        'subject' => 'Password reset assistance',
        'title' => 'Reset your password',
        'body' => 'A permitted account-support request was made for your account. If you expected this, use the link below to choose a new password.',
        'action' => 'Reset password',
        'guidance' => 'If you did not expect this request, ignore this email or contact your administrator. Your password will not change.',
    ],
    'pending' => [
        'subject' => 'Confirm your new email address',
        'title' => 'Confirm your new email',
        'body' => 'Verify this new email address to complete your request. Your current sign-in email remains unchanged until verification is complete.',
        'action' => 'Verify new email',
        'guidance' => 'If you did not request this change, ignore this email.',
    ],
    'changed' => [
        'subject' => 'Your account email was changed',
        'title' => 'Your sign-in email has changed',
        'body' => 'The email address used to sign in to your account has been changed and verified. This notification was sent to your previous address.',
        'guidance' => 'If you did not make this change, contact your administrator immediately.',
    ],
    'announcement' => [
        'subject' => 'New announcement available',
        'title' => 'A new announcement is available',
        'body' => 'Sign in to the portal to read an announcement shared with your authorized workspace.',
        'action' => 'Open announcement',
        'guidance' => 'You receive announcement email because you enabled this category. Manage your choices in Account Preferences.',
    ],
    'expiry' => 'This link expires :minutes minutes after it was created.',
    'expiry_unknown' => 'If the link has expired, request a new one.',
    'fallback' => 'If the button does not work, copy and paste this link into your browser:',
    'copyright' => '© :year :name. All rights reserved.',
];

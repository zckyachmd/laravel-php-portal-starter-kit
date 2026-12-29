<?php

return [
    // Initial policy for a new installation only. The additive migration
    // records the explicit value; subsequent environment changes are not a
    // runtime override of the persisted policy. Null disables expiry.
    'expiry_days' => filter_var(env('PORTAL_PASSWORD_EXPIRY_DAYS'), FILTER_VALIDATE_INT, [
        'options' => ['min_range' => 1, 'max_range' => 36500],
    ]) ?: null,
];

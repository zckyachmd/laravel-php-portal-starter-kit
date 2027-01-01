<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Initial Super Administrator
    |--------------------------------------------------------------------------
    |
    | Required identity for a new installation: name, username and email.
    | The installer reads PORTAL_BOOTSTRAP_PASSWORD separately (minimum eight
    | characters); the password is never included in config cache. Remove that
    | bootstrap password from the environment after successful installation.
    | Existing credentials and administrator roles are never rewritten here.
    |
    */

    'admin' => [
        'name' => env('PORTAL_BOOTSTRAP_NAME'),
        'username' => env('PORTAL_BOOTSTRAP_USERNAME'),
        'email' => env('PORTAL_BOOTSTRAP_EMAIL'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Initial Add-on Availability
    |--------------------------------------------------------------------------
    |
    | Desired Chat and Announcements states when the installer creates the
    | first protected administrator. Both default to true; use literal true
    | or false. An unavailable add-on stays off. Changing these variables
    | after installation does not override persisted module policy.
    |
    */

    'addons' => [
        'chat' => env('PORTAL_BOOTSTRAP_CHAT_ENABLED', true),
        'announcements' => env('PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED', true),
    ],

    /*
    |--------------------------------------------------------------------------
    | Optional Initial Team
    |--------------------------------------------------------------------------
    |
    | Leave the name and description blank to create no team or membership.
    | These fields are installation-only and are not a replacement for Teams
    | management. Existing teams and memberships are not modified on restart.
    |
    */

    'team' => [
        'name' => env('PORTAL_BOOTSTRAP_TEAM_NAME'),
        'description' => env('PORTAL_BOOTSTRAP_TEAM_DESCRIPTION'),
    ],

];

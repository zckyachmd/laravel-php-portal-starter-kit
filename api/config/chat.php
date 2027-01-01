<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Operator-Provisioned Chat Key File
    |--------------------------------------------------------------------------
    |
    | Absolute, canonical path to the protected JSON key-ring outside the
    | application/repository. The runtime rejects symlinks, paths inside the
    | project and files readable by group/others. Only the path is cached;
    | key material stays in the file. Missing or invalid keys make Chat
    | unavailable; no APP_KEY fallback is permitted.
    |
    */

    'key_file' => env('PORTAL_CHAT_KEY_FILE'),

];

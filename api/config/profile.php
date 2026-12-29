<?php

return [
    // Local image editing remains optional. Templates work without GD.
    'cover_upload_enabled' => env('PORTAL_PROFILE_COVER_UPLOAD_ENABLED', true) === true,
];

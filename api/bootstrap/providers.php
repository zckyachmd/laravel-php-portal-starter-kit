<?php

use App\Providers\AddonRuntimeServiceProvider;
use App\Providers\AnnouncementRuntimeServiceProvider;
use App\Providers\AppServiceProvider;
use App\Providers\ChatRuntimeServiceProvider;
use App\Providers\DatabaseServiceProvider;

return [
    AppServiceProvider::class,
    DatabaseServiceProvider::class,
    AddonRuntimeServiceProvider::class,
    AnnouncementRuntimeServiceProvider::class,
    ChatRuntimeServiceProvider::class,
];

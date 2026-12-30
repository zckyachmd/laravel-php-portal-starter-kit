<?php

use App\Providers\AddonRuntimeServiceProvider;
use App\Providers\AppServiceProvider;
use App\Providers\ChatRuntimeServiceProvider;
use App\Providers\NewsRuntimeServiceProvider;

return [
    AppServiceProvider::class,
    AddonRuntimeServiceProvider::class,
    NewsRuntimeServiceProvider::class,
    ChatRuntimeServiceProvider::class,
];

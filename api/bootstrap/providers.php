<?php

use App\Providers\AddonRuntimeServiceProvider;
use App\Providers\AppServiceProvider;
use App\Providers\ChatRuntimeServiceProvider;

return [
    AppServiceProvider::class,
    AddonRuntimeServiceProvider::class,
    ChatRuntimeServiceProvider::class,
];

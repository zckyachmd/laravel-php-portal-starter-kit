<?php

use App\Providers\AddonRuntimeServiceProvider;
use App\Providers\AppServiceProvider;
use App\Providers\NewsRuntimeServiceProvider;

return [
    AppServiceProvider::class,
    AddonRuntimeServiceProvider::class,
    NewsRuntimeServiceProvider::class,
];

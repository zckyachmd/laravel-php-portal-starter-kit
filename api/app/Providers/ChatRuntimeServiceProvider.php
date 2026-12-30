<?php

namespace App\Providers;

use App\Chat\ChatAddonAdapter;
use App\Chat\Crypto\ChatCryptoUnavailable;
use App\Chat\Crypto\ChatFileKeySource;
use App\Chat\Crypto\ChatKeyRing;
use App\Chat\Crypto\ChatKeySource;
use Illuminate\Support\ServiceProvider;

final class ChatRuntimeServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ChatKeySource::class, ChatFileKeySource::class);
        // Resolve a fresh verified ring per request/operation; no secret in config/cache.
        $this->app->bind(ChatKeyRing::class, fn ($app) => $app->make(ChatKeySource::class)->ring() ?? throw new ChatCryptoUnavailable);
        $this->app->tag(ChatAddonAdapter::class, AddonRuntimeServiceProvider::ADAPTER_TAG);
    }
}

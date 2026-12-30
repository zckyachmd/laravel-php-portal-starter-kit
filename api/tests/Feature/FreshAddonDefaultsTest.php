<?php

use App\Chat\Crypto\ChatKeyRing;
use App\Chat\Crypto\ChatKeySource;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Settings\NewsSettings;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('initializes default ON independently on an empty first install without granting any permission or bypassing Chat key readiness', function (): void {
    $source = new class implements ChatKeySource
    {
        public ?ChatKeyRing $key = null;

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    app()->instance(ChatKeySource::class, $source);
    $direct = DB::table('model_has_permissions')->count();
    $roles = DB::table('role_has_permissions')->count();
    $this->artisan('app:addons:initialize-fresh-defaults')->assertFailed();
    expect(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
    $this->artisan('app:addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(NewsSettings::class)->enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeTrue()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse();
    $source->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture-v1', ['fixture-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
    $this->artisan('app:addons:initialize-fresh-defaults', ['--confirm' => true])->assertSuccessful();
    expect(app(AddonPolicy::class)->current(AddonKey::Chat))->toMatchArray(['enabled' => true, 'deployment_available' => true, 'policy_version' => 1]);
    expect(app(AddonPolicy::class)->current(AddonKey::News))->toMatchArray(['enabled' => true, 'policy_version' => 1]);
    $this->artisan('app:addons:initialize-fresh-defaults', ['--confirm' => true])->assertSuccessful();
    expect(DB::table('model_has_permissions')->count())->toBe($direct)->and(DB::table('role_has_permissions')->count())->toBe($roles);
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeFalse();
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->oversight_enabled)->toBeFalse();
    expect(app(RuntimeSettings::class)->read(NewsSettings::class)->push_enabled)->toBeFalse();
    expect(DB::table('portal_runtime_setting_changes')->whereIn('domain', ['announcements', 'chat'])->count())->toBe(0);
});

it('does not change choices or register definitions on populated or upgraded installations', function (): void {
    User::factory()->create();
    $this->artisan('app:addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(NewsSettings::class)->enabled)->toBeFalse()->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
});

it('preserves existing migration histories even when no accounts exist', function (): void {
    DB::table('migrations')->where('migration', '2026_12_30_000043_create_chat_settings_foundation')->update(['batch' => 2]);
    $this->artisan('app:addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(NewsSettings::class)->enabled)->toBeFalse()->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
});

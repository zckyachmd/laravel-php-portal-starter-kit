<?php

use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Settings\ApplicationBranding;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

function applicationSettingsActor(bool $view = true, bool $manage = true): User
{
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('application-settings-test-password')]);
    $user->givePermissionTo(Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'));
    if ($view) {
        $user->givePermissionTo(Permission::findByName(ApplicationSettings::VIEW, 'web'));
    }
    if ($manage) {
        $user->givePermissionTo(Permission::findByName(ApplicationSettings::MANAGE, 'web'));
    }

    return $user;
}

it('defaults safely, exposes only application presentation and rejects unauthorized settings writes', function (): void {
    $defaults = app(ApplicationSettings::class)->current();
    expect(Arr::only($defaults, ['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'locale_locked', 'timezone_locked', 'version', 'brand']))->toBe([
        'name' => trim(config('app.name')), 'tagline' => 'Member workspace', 'support_email' => null, 'support_phone' => null,
        'default_locale' => 'en', 'default_timezone' => 'Asia/Jakarta', 'default_appearance' => 'system',
        'locale_locked' => false, 'timezone_locked' => false, 'version' => 1,
        'brand' => ['logo' => null, 'artwork' => null, 'upload_available' => app(ApplicationBranding::class)->canUpload()],
    ]);
    $this->getJson('/api/v1/application')->assertOk()->assertExactJson(Arr::only($defaults, ['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'locale_locked', 'timezone_locked', 'version', 'brand', 'palette']))->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/settings/application')->assertUnauthorized();
    $actor = applicationSettingsActor(view: false, manage: true);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'application-settings-test-password'])->assertOk();
    $this->getJson('/api/v1/settings/application')->assertForbidden();
    $this->patchJson('/api/v1/settings/application', $defaults)->assertForbidden();
    $this->patchJson('/api/v1/settings/application', [])->assertForbidden();
    $actor->givePermissionTo(ApplicationSettings::VIEW);
    $actor->revokePermissionTo(ApplicationSettings::MANAGE);
    $actor->refresh();
    $this->actingAs($actor, 'web');
    $this->getJson('/api/v1/settings/application')->assertOk();
    $this->patchJson('/api/v1/settings/application', $defaults)->assertForbidden();
});

it('projects the configured branding upload capability through the public API without a frontend flag', function (): void {
    setRuntimeFixture('branding', ['upload_enabled' => true]);
    $supported = extension_loaded('gd') && function_exists('imagecreatefromstring') && function_exists('imagepng') && function_exists('imagejpeg');
    expect(app(ApplicationBranding::class)->canUpload())->toBe($supported);
    $this->getJson('/api/v1/application')->assertOk()->assertJsonPath('brand.upload_available', $supported);
    setRuntimeFixture('branding', ['upload_enabled' => false]);
    expect(app(ApplicationBranding::class)->canUpload())->toBeFalse();
    $this->getJson('/api/v1/application')->assertOk()->assertJsonPath('brand.upload_available', false)->assertJsonPath('version', 1);
});

it('requires fresh proof and exact version, independently locks effective locale and timezone, and preserves personal values and audit', function (): void {
    $actor = applicationSettingsActor();
    $actor->preferences()->create(['locale' => 'en', 'timezone' => 'UTC', 'appearance' => 'dark']);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'application-settings-test-password'])->assertOk();
    $settings = app(ApplicationSettings::class)->current();
    $request = array_replace($settings, [
        'name' => 'Example Portal', 'tagline' => 'Workspace', 'support_email' => 'support@example.test',
        'default_locale' => 'id', 'default_timezone' => 'Asia/Tokyo', 'default_appearance' => 'light',
        'locale_locked' => true, 'timezone_locked' => true,
    ]);
    $path = '/api/v1/settings/application';
    $preferences = '/api/v1/account/preferences';
    $this->patchJson($path, $request)->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'application-settings-test-password'])->assertCreated();
    $this->patchJson($path, array_replace($request, ['version' => 2]))->assertStatus(409);
    $this->patchJson($path, $request)->assertOk()->assertJsonPath('version', 2)->assertSessionMissing('auth.password_confirmed_at');
    $this->getJson('/api/v1/application')->assertJsonPath('locale_locked', true)->assertJsonPath('default_locale', 'id');
    $this->getJson($preferences)->assertJsonPath('locale', 'id')->assertJsonPath('timezone', 'Asia/Tokyo')->assertJsonPath('appearance', 'dark')->assertJsonPath('locale_locked', true);
    $this->patchJson($preferences, ['locale' => 'en', 'timezone' => 'UTC', 'appearance' => 'system'])->assertUnprocessable()->assertJsonValidationErrors(['locale', 'timezone']);
    $this->patchJson($preferences, ['locale' => 'id', 'timezone' => 'Asia/Tokyo', 'appearance' => 'system'])->assertOk()->assertJsonPath('appearance', 'system');
    $this->assertDatabaseHas('user_preferences', ['user_id' => $actor->id, 'locale' => 'en', 'timezone' => 'UTC', 'appearance' => 'system']);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'application-settings-test-password'])->assertCreated();
    $request = array_replace($request, ['version' => 2, 'locale_locked' => false]);
    $this->patchJson($path, $request)->assertOk()->assertJsonPath('version', 3);
    $this->getJson($preferences)->assertJsonPath('locale', 'en')->assertJsonPath('timezone', 'Asia/Tokyo');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'application-settings-test-password'])->assertCreated();
    $this->patchJson($path, array_replace($request, ['version' => 3, 'timezone_locked' => false]))->assertOk()->assertJsonPath('version', 4);
    $this->getJson($preferences)->assertJsonPath('locale', 'en')->assertJsonPath('timezone', 'UTC');
    expect(DB::table('activity_log')->where('log_name', 'settings_app')->count())->toBe(3);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'settings_app', 'causer_id' => $actor->id, 'revision' => 2]);
});

it('uses application defaults for absent values, including appearance, and never writes forced values as personal overrides', function (): void {
    $actor = applicationSettingsActor();
    setRuntimeApplicationFixture(['default_locale' => 'id', 'default_timezone' => 'Asia/Tokyo', 'default_appearance' => 'light', 'locale_locked' => true]);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'application-settings-test-password'])->assertOk();
    $this->getJson('/api/v1/account/preferences')->assertJsonPath('locale', 'id')->assertJsonPath('timezone', 'Asia/Tokyo')->assertJsonPath('appearance', 'light');
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'id', 'timezone' => 'Asia/Tokyo', 'appearance' => 'dark'])->assertOk();
    $this->assertDatabaseHas('user_preferences', ['user_id' => $actor->id, 'locale' => null, 'timezone' => null, 'appearance' => 'dark']);
    setRuntimeApplicationFixture(['default_locale' => 'en', 'default_timezone' => 'UTC', 'locale_locked' => false]);
    $this->getJson('/api/v1/account/preferences')->assertJsonPath('locale', 'en')->assertJsonPath('timezone', 'UTC')->assertJsonPath('appearance', 'dark');
});

it('saves normalized branding only with current authorized settings proof and exposes only committed exact media', function (): void {
    if (! app(ApplicationBranding::class)->canUpload()) {
        $this->markTestSkipped('GD is required for the raster fixture.');
    }
    $make = function (int $w, int $h): string {
        $canvas = imagecreatetruecolor($w, $h);
        imagefill($canvas, 0, 0, imagecolorallocate($canvas, 20, 40, 60));
        ob_start();
        imagepng($canvas);
        $bytes = ob_get_clean();

        return base64_encode($bytes);
    };
    $actor = applicationSettingsActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'application-settings-test-password'])->assertOk();
    $settings = app(ApplicationSettings::class)->current();
    $input = $settings + ['brand_images' => ['logo' => $make(256, 256), 'artwork' => $make(960, 1200)]];
    $path = '/api/v1/settings/application';
    $proof = fn () => $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'application-settings-test-password'])->assertCreated();
    $this->patchJson($path, $input)->assertStatus(423);
    $proof();
    $this->patchJson($path, array_replace($input, ['brand_images' => ['logo' => $make(64, 64)]]))->assertUnprocessable();
    expect(DB::table('activity_log')->where('log_name', 'settings_app')->count())->toBe(0);
    $proof();
    $this->patchJson($path, array_replace($input, ['version' => 2]))->assertConflict();
    $proof();
    $saved = $this->patchJson($path, $input)->assertOk()->assertJsonPath('version', 2)->json();
    $logo = $saved['brand']['logo'];
    $artwork = $saved['brand']['artwork'];
    expect($logo)->not->toBeNull();
    expect($artwork)->not->toBeNull();
    $audit = DB::table('activity_log')->where('log_name', 'settings_app')->first();
    expect(json_encode($audit))->not->toContain($input['brand_images']['logo'], $logo);
    expect(json_decode($audit->attribute_changes, true)['application.brand'])->toBe(['before' => null, 'after' => 'Changed']);
    $this->getJson('/api/v1/application')->assertExactJson(Arr::only($saved, ['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'locale_locked', 'timezone_locked', 'version', 'brand', 'palette']));
    foreach (['logo' => [$logo, 256, 256, 'image/png'], 'favicon' => [$logo, 64, 64, 'image/png'], 'artwork' => [$artwork, 960, 1200, 'image/jpeg']] as $kind => [$revision, $w, $h, $mime]) {
        $response = $this->get('/api/v1/application/brand/'.$kind.'?revision='.$revision)->assertOk()->assertHeader('Content-Type', $mime)->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Content-Type-Options', 'nosniff');
        $header = getimagesizefromstring($response->getContent());
        expect([$header[0], $header[1]])->toBe([$w, $h]);
    }
    setRuntimeFixture('branding', ['upload_enabled' => false]);
    $proof();
    $this->patchJson($path, array_replace($input, ['version' => 2, 'branding_upload_enabled' => false]))->assertForbidden();
    $proof();
    $this->patchJson($path, array_replace($settings, ['version' => 2, 'brand_images' => ['logo' => null]]))->assertOk()->assertJsonPath('brand.logo', null)->assertJsonPath('brand.artwork', $artwork);
    $this->get('/api/v1/application/brand/logo?revision='.$logo)->assertNotFound();
    $this->get('/api/v1/application/brand/favicon?revision='.$logo)->assertNotFound();
});

it('stores only normalized optional organization support phones with independent email and fresh proof', function (): void {
    $actor = applicationSettingsActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'application-settings-test-password'])->assertOk();
    $path = '/api/v1/settings/application';
    $proof = fn () => $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'application-settings-test-password'])->assertCreated();
    $initial = app(ApplicationSettings::class)->current();
    // Reserved NANP fictional number range; never dial or dispatch any external contact.
    $input = array_replace($initial, ['support_email' => null, 'support_phone' => '+1 (202) 555-0142']);
    $this->patchJson($path, $input)->assertStatus(423);
    $proof();
    $this->patchJson($path, array_replace($input, ['support_phone' => 'tel:+12025550142']))->assertUnprocessable()->assertJsonValidationErrors(['support_phone']);
    $this->patchJson($path, array_replace($input, ['version' => 2]))->assertConflict();
    $saved = $this->patchJson($path, $input)->assertOk()->assertJsonPath('version', 2)->assertJsonPath('support_phone', '+12025550142')->assertJsonPath('support_email', null)->json();
    $this->getJson('/api/v1/application')->assertOk()->assertJsonPath('support_phone', '+12025550142')->assertJsonPath('support_email', null);
    $audit = DB::table('activity_log')->where('log_name', 'settings_app')->first();
    expect(json_encode($audit))->not->toContain('+12025550142');
    expect(json_decode($audit->attribute_changes, true)['application.support_phone'])->toBe(['before' => null, 'after' => 'Changed']);
    $proof();
    $legacy = Arr::except($saved, ['support_phone']);
    $this->patchJson($path, $legacy)->assertOk()->assertJsonPath('support_phone', '+12025550142')->assertJsonPath('version', 2);
    $proof();
    $this->patchJson($path, array_replace($saved, ['support_phone' => null, 'support_email' => 'support@example.test']))->assertOk()->assertJsonPath('version', 3)->assertJsonPath('support_phone', null)->assertJsonPath('support_email', 'support@example.test');
    $this->getJson('/api/v1/application')->assertOk()->assertJsonPath('support_phone', null)->assertJsonPath('support_email', 'support@example.test');
    expect(DB::table('activity_log')->where('log_name', 'settings_app')->count())->toBe(2);
});

it('initializes the nullable support property exactly once without advancing revision', function (): void {
    $repo = SettingsRepositoryFactory::create();
    expect($repo->getPropertiesInGroup('application'))->toHaveKey('support_phone', null)
        ->and(app(RuntimeSettings::class)->revision('application')['version'])->toBe(1)
        ->and(DB::table('settings')->where('group', 'application')->where('name', 'support_phone')->count())->toBe(1);
});

it('preserves defaults, validates both palette appearances, and persists only with the existing proof and revision', function (): void {
    $actor = applicationSettingsActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'application-settings-test-password'])->assertOk();
    $settings = app(ApplicationSettings::class)->current();
    expect($settings['palette']['template'])->toBe('portal');
    $palette = $settings['palette'];
    $palette['template'] = 'mist';
    $palette['light']['main'] = '#0f766e';
    $invalid = $palette;
    $invalid['dark']['text'] = '#151515';
    $this->patchJson('/api/v1/settings/application', [...$settings, 'palette' => $invalid])->assertUnprocessable()->assertJsonValidationErrors(['palette']);
    $invalid['dark']['text'] = 'red; background: url(example)';
    $this->patchJson('/api/v1/settings/application', [...$settings, 'palette' => $invalid])->assertUnprocessable();
    $invalid = $palette;
    $invalid['light']['background'] = '#000000';
    $invalid['light']['text'] = '#FFFFFF';
    $this->patchJson('/api/v1/settings/application', [...$settings, 'palette' => $invalid])->assertUnprocessable();

    $this->patchJson('/api/v1/settings/application', [...$settings, 'palette' => $palette])->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'application-settings-test-password'])->assertCreated();
    $this->patchJson('/api/v1/settings/application', [...$settings, 'palette' => $palette])->assertOk()->assertJsonPath('palette.light.main', '#0F766E')->assertJsonPath('version', $settings['version'] + 1);
    $this->getJson('/api/v1/application')->assertJsonPath('palette.template', 'mist')->assertJsonPath('palette.light.main', '#0F766E');
});

<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
|
| The closure you provide to your test functions is always bound to a specific PHPUnit test
| case class. By default, that class is "PHPUnit\Framework\TestCase". Of course, you may
| need to change it using the "pest()" function to bind different classes or traits.
|
*/

pest()->extend(TestCase::class)
 // ->use(RefreshDatabase::class)
    ->in('Feature');

/*
|--------------------------------------------------------------------------
| Expectations
|--------------------------------------------------------------------------
|
| When you're writing tests, you often need to check that values meet certain conditions. The
| "expect()" function gives you access to a set of "expectations" methods that you can use
| to assert different things. Of course, you may extend the Expectation API at any time.
|
*/

expect()->extend('toBeOne', function () {
    return $this->toBe(1);
});

/*
|--------------------------------------------------------------------------
| Functions
|--------------------------------------------------------------------------
|
| While Pest is very powerful out-of-the-box, you may have some testing code specific to your
| project that you don't want to repeat in every file. Here you can also expose helpers as
| global functions to help you to reduce the number of lines of code in your test files.
|
*/

function something()
{
    // ..
}

/** Set an explicit persisted policy in an isolated test database, not runtime config. */
function setForceMfaFixture(bool $required): void
{
    setRuntimeAuthFixture(['force_mfa' => $required]);
}

/** Set typed persisted policy in an isolated test fixture, never live app code. */
function setRuntimeFixture(string $group, array $values): void
{
    foreach ($values as $name => $value) {
        expect(DB::table('settings')->where('group', $group)->where('name', $name)->update(['payload' => json_encode($value, JSON_THROW_ON_ERROR)]))->toBe(1);
    }
}
function setRuntimeAuthFixture(array $values): void
{
    $admission = array_intersect_key($values, array_flip(['registration_enabled', 'invitation_enabled']));
    $auth = array_intersect_key($values, array_flip(['force_mfa', 'password_expiry_days', 'passkeys_enabled', 'forgot_password_enabled', 'reset_email_enabled', 'allow_username_sign_in']));
    $epochs = array_intersect_key($values, array_flip(['version', 'recovery_epoch', 'invitation_epoch']));
    setRuntimeFixture('authentication', $auth);
    setRuntimeFixture('admission', $admission);
    if ($epochs !== []) {
        DB::table('portal_settings_revisions')->where('domain', 'authentication')->update($epochs);
    }
}
function setRuntimeApplicationFixture(array $values): void
{
    $ordinary = array_diff_key($values, array_flip(['logo_revision', 'logo_image', 'favicon_revision', 'favicon_image', 'artwork_revision', 'artwork_image']));
    setRuntimeFixture('application', $ordinary);
    foreach (['logo', 'favicon', 'artwork'] as $kind) {
        if (! array_key_exists($kind.'_revision', $values)) {
            continue;
        }
        if ($kind !== 'favicon') {
            setRuntimeFixture('branding', [$kind.'_revision' => $values[$kind.'_revision']]);
        }
        DB::table('portal_branding_media')->updateOrInsert(['kind' => $kind], ['revision' => $values[$kind.'_revision'], 'image' => $values[$kind.'_image']]);
    }
}

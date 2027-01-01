<?php

use App\Services\Installation\MigrationHistory;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->originalProductBase = base_path();
    $this->productFixtureDirectory = sys_get_temp_dir().'/product-fixture-'.Str::uuid();
    mkdir($this->productFixtureDirectory, 0700);
    mkdir($this->productFixtureDirectory.'/api', 0700);
    mkdir($this->productFixtureDirectory.'/.git', 0700);
    touch($this->productFixtureDirectory.'/.git/HEAD');
    touch($this->productFixtureDirectory.'/Makefile');
    touch($this->productFixtureDirectory.'/api/composer.json');
    $this->productFixture = $this->productFixtureDirectory.'/api/product.json';
    copy(base_path('product.example.json'), $this->productFixtureDirectory.'/api/product.example.json');
    app()->setBasePath($this->productFixtureDirectory.'/api');
    // Invalid driver plus strict facade mock proves product configuration does not touch a database.
    config(['database.default' => 'unreachable-offline-fixture', 'product' => null]);
    DB::shouldReceive('connection')->never();
    DB::shouldReceive('transaction')->never();
    DB::shouldReceive('getDriverName')->never();
});

afterEach(function (): void {
    app()->setBasePath($this->originalProductBase);
    File::deleteDirectory($this->productFixtureDirectory);
});

it('derives a new valid product offline and refuses another derivation without regenerating identity', function (): void {
    $original = ProductProfile::template($this->productFixtureDirectory.'/api/product.example.json');
    $mode = $original['teams_mode'] === 'team_workspace' ? 'single_workspace' : 'team_workspace';
    $this->artisan('product:configure', ['--derive' => true, '--teams-mode' => $mode])->expectsConfirmation('Replace the starter manifest for this new derivative?', 'yes')->assertSuccessful();
    $next = ProductProfile::read($this->productFixture);
    expect($next['product_id'])->not->toBe($original['product_id'])
        ->and($next['teams_mode'])->toBe($mode)
        ->and($next['schema_contract'])->toBe($original['schema_contract']);
    expect(fn () => ProductProfile::current())->toThrow(RuntimeException::class);
    config(['product' => $next]);
    $before = file_get_contents($this->productFixture);
    $this->artisan('product:configure')->assertFailed();
    $this->artisan('product:configure', ['--derive' => true])->assertFailed();
    expect(file_get_contents($this->productFixture))->toBe($before);
});

it('uses an explicitly selected stable product UUID without contacting database', function (): void {
    $id = (string) Str::uuid7();
    $this->artisan('product:configure', ['--derive' => true, '--product-id' => $id])->expectsConfirmation('Replace the starter manifest for this new derivative?', 'yes')->assertSuccessful();
    expect(ProductProfile::read($this->productFixture)['product_id'])->toBe($id);
});

it('rejects invalid or cancelled input without changing manifest bytes', function (): void {
    $this->artisan('product:configure', ['--no-interaction' => true])->assertFailed();
    foreach ([['--derive' => true, '--teams-mode' => 'malformed'], ['--derive' => true, '--product-id' => 'invalid'], ['--product-id' => (string) Str::uuid()], ['--derive' => true, '--product-id' => ProductProfile::TEMPLATE_PRODUCT_ID]] as $options) {
        $this->artisan('product:configure', $options)->assertFailed();
        expect(file_exists($this->productFixture))->toBeFalse();
    }
    $this->artisan('product:configure', ['--derive' => true])->expectsConfirmation('Replace the starter manifest for this new derivative?', 'no')->assertFailed();
    expect(file_exists($this->productFixture))->toBeFalse();
});

it('refuses local environment files, key, database, config cache or storage artifacts', function (string $relative): void {
    $path = $this->productFixtureDirectory.'/'.$relative;
    File::ensureDirectoryExists(dirname($path), 0700);
    touch($path);
    $this->artisan('product:configure', ['--derive' => true])->assertFailed();
    expect(file_exists($this->productFixture))->toBeFalse();
})->with(['.env', 'api/.env', 'api/.env.local', 'docker/dev/.env', '.docker/dev/keys/app.key', '.local/fixture', 'api/database/database.sqlite', 'api/storage/test.key', 'api/bootstrap/cache/config.php', 'api/storage/app/private/fixture', 'api/storage/framework/sessions/fixture']);

it('refuses packaged or non-source layouts even with the template manifest', function (): void {
    File::deleteDirectory($this->productFixtureDirectory.'/.git');
    $this->artisan('product:configure', ['--derive' => true])->assertFailed();
    expect(file_exists($this->productFixture))->toBeFalse();
});

it('refuses a manifest contract unsupported by this release before migration or seeding', function (): void {
    $unsupported = [...ProductProfile::template($this->productFixtureDirectory.'/api/product.example.json'), 'product_id' => (string) Str::uuid(), 'schema_contract' => ProductProfile::SUPPORTED_SCHEMA_CONTRACT + 1];
    file_put_contents($this->productFixture, json_encode($unsupported, JSON_THROW_ON_ERROR));
    config(['product' => $unsupported]);
    expect(fn () => ProductProfile::current())->toThrow(RuntimeException::class, 'The product manifest schema contract is not supported by this release.');
    expect(fn () => app(MigrationHistory::class)->assertKnown(app(Migrator::class)))->toThrow(RuntimeException::class, 'The product manifest schema contract is not supported by this release.');
    $before = file_get_contents($this->productFixture);
    $this->artisan('product:configure')->assertFailed();
    $this->artisan('app:check')->assertFailed();
    expect(file_get_contents($this->productFixture))->toBe($before);
});

it('rejects the missing or reserved profile before installed identity or migration access', function (): void {
    expect(fn () => ProductProfile::current())->toThrow(RuntimeException::class, 'Product is not configured.');
    expect(fn () => app(MigrationHistory::class)->assertKnown(app(Migrator::class)))->toThrow(RuntimeException::class, 'Product is not configured.');
    $this->artisan('app:install')->assertFailed();
    $this->artisan('app:check')->assertFailed();
    copy($this->productFixtureDirectory.'/api/product.example.json', $this->productFixture);
    config(['product' => ProductProfile::read($this->productFixture)]);
    expect(fn () => ProductProfile::current())->toThrow(RuntimeException::class, 'Product is not configured.');
    $this->artisan('product:configure', ['--derive' => true])->assertFailed();
    $this->artisan('app:check')->assertFailed();
    expect(ProductProfile::read($this->productFixture)['product_id'])->toBe(ProductProfile::TEMPLATE_PRODUCT_ID);
});

it('guides a no-flag interactive derivation and generates a stable identity only after confirmation', function (): void {
    $choices = ['Team workspace (Teams enabled)', 'Single workspace (no Teams)'];
    $this->artisan('product:configure')->expectsChoice('Choose the product workspace mode', $choices[1], $choices)
        ->expectsConfirmation('Replace the starter manifest for this new derivative?', 'no')->assertFailed();
    expect(file_exists($this->productFixture))->toBeFalse();
    $this->artisan('product:configure')->expectsChoice('Choose the product workspace mode', $choices[1], $choices)
        ->expectsOutput('Workspace: single_workspace')->expectsConfirmation('Replace the starter manifest for this new derivative?', 'yes')->assertSuccessful();
    $profile = ProductProfile::readConfigured($this->productFixture);
    expect($profile['teams_mode'])->toBe('single_workspace')->and(Str::isUuid($profile['product_id'], 4))->toBeTrue();
    config(['product' => $profile]);
    $before = file_get_contents($this->productFixture);
    $this->artisan('product:configure')->assertFailed();
    expect(file_get_contents($this->productFixture))->toBe($before);
});

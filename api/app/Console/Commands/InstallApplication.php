<?php

namespace App\Console\Commands;

use App\Actions\Fortify\CreateNewUser;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\ProtectedAddonAdministratorPermissions;
use App\Services\Access\ProtectedAdministrator;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Installation\BootstrapTeam;
use App\Services\Installation\InstallationCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Installation\InstallationSeedState;
use App\Services\Installation\MigrationHistory;
use App\Services\Modules\Addons\AddonRuntimeRegistry;
use App\Services\Modules\Addons\FreshAddonDefaults;
use App\Support\Installation\ProductProfile;
use Illuminate\Console\Command;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Throwable;

final class InstallApplication extends Command
{
    protected $signature = 'app:install
        {--deploy : Apply pending migrations during a maintenance window}';

    protected $description = 'Install an empty portal or verify the existing installation before startup.';

    public function handle(Migrator $migrator, InstallationProfile $profile, InstallationCatalog $catalog): int
    {
        try {
            ProductProfile::current();
            DB::transaction(function () use ($migrator, $profile, $catalog): void {
                if (DB::getDriverName() === 'pgsql') {
                    DB::statement("SET LOCAL lock_timeout = '120s'");
                    DB::selectOne('SELECT pg_advisory_xact_lock(741059, 1)');
                } elseif (DB::getDriverName() !== 'sqlite' || app()->isProduction()) {
                    throw new RuntimeException('Use PostgreSQL for concurrent or production installations.');
                }

                ProductProfile::current();
                $history = app(MigrationHistory::class);
                $ran = $history->assertKnown($migrator);
                $files = array_keys($history->files($migrator));
                $pending = array_diff($files, $ran);
                $fresh = $ran === [];
                $bootstrap = $fresh || ($pending === [] && Schema::hasTable('users') && ! DB::table('users')->exists());
                if (! $bootstrap) {
                    $profile->verifyIdentity();
                    if ($pending !== [] && ! $this->option('deploy')) {
                        throw new RuntimeException('Pending migrations. Run the deployment procedure before startup.');
                    }
                }
                $credentials = null;
                $addonDefaults = [];
                $team = null;
                if ($bootstrap) {
                    $credentials = $this->credentials();
                    $addonDefaults = $this->addonDefaults();
                    $team = app(BootstrapTeam::class)->configured();
                }
                if ($pending !== [] && $this->call('migrate', ['--force' => true]) !== self::SUCCESS) {
                    throw new RuntimeException('Migration failed.');
                }
                if ($bootstrap) {
                    if ($this->call('db:seed', ['--force' => true]) !== self::SUCCESS) {
                        throw new RuntimeException('Required initialization failed.');
                    }
                    app(InstallationSeedState::class)->assertReadyForBootstrap();
                }

                $profile->verify();
                $catalog->syncCoreDefinitions();
                if ($credentials !== null) {
                    $administrator = $this->installAdministrator($credentials, $addonDefaults);
                    if ($team !== null) {
                        app(BootstrapTeam::class)->create($administrator, $team);
                    }
                }
                $catalog->verify();
            });
        } catch (ValidationException $exception) {
            $this->error('Invalid bootstrap fields: '.implode(', ', array_keys($exception->errors())));

            return self::FAILURE;
        } catch (Throwable $exception) {
            $this->error('Portal installation or readiness check failed. Verify the database, installation profile and bootstrap settings.');
            if ($exception::class === RuntimeException::class) {
                $this->error($exception->getMessage());
            }

            return self::FAILURE;
        }

        $this->info('Portal ready.');

        return self::SUCCESS;
    }

    /** @return array<string, string> */
    private function credentials(): array
    {
        return Validator::make([
            ...config('bootstrap.admin'),
            'password' => Env::get('PORTAL_BOOTSTRAP_PASSWORD'),
        ], [
            'name' => ['required', 'string', 'max:255'],
            'username' => ['required', 'string'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:8'],
        ])->validate();
    }

    /** @return array<string, bool> */
    private function addonDefaults(): array
    {
        $rules = [];
        foreach (AddonKey::cases() as $key) {
            $rules[$key->value] = ['required', 'boolean:strict'];
        }

        return Validator::make((array) config('bootstrap.addons'), $rules)->validate();
    }

    /**
     * @param  array<string, string>  $input
     * @param  array<string, bool>  $desiredAddons
     */
    private function installAdministrator(#[\SensitiveParameter] array $input, array $desiredAddons): User
    {
        AccessMutationLock::acquire();
        $defaults = app(FreshAddonDefaults::class);
        $registry = app(AddonRuntimeRegistry::class);
        $enabledAddons = [];
        foreach (AddonKey::cases() as $key) {
            $result = $registry->find($key) === null ? 'unavailable' : $defaults->initialize($key, $desiredAddons[$key->value]);
            if ($result === 'unavailable') {
                $this->warn($key->value.' is unavailable and remains disabled.');
            } elseif ($result === 'enabled') {
                $enabledAddons[] = $key;
            }
        }

        $input['password_confirmation'] = $input['password'];
        $user = app(CreateNewUser::class)->createBootstrapAdministrator($input);
        $user->forceFill(['email_verified_at' => now()])->save();
        $role = Role::create(['name' => 'Super Admin', 'guard_name' => 'web']);
        DB::table('roles')->where('id', $role->getKey())->update([
            'definition_version' => 1,
            'name_key' => 'super admin',
            'version' => 1,
        ]);
        $user->assignRole($role);
        app(ProtectedAdministrator::class)->designate((string) $role->getKey(), (string) $user->getKey());
        // Only this pristine installation path is authorized by the explicit bootstrap
        // add-on choices. Existing installs never reconcile role grants automatically.
        foreach ($enabledAddons as $key) {
            $permissions = array_keys(RuntimePermissionCatalog::addonGlobal($key));
            throw_if($permissions === [], RuntimeException::class, 'Enabled bootstrap add-on has no registered application permissions.');
            $version = DB::table('roles')->whereNotNull('name_key')->where('id', $role->getKey())->value('version');
            app(ProtectedAddonAdministratorPermissions::class)->apply($key, (string) $role->getKey(), (string) $user->getKey(), (string) $version, 'grant', $permissions);
        }

        return $user->refresh();
    }
}

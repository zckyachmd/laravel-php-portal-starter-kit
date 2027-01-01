<?php

namespace App\Services\Settings;

use App\Models\User;
use App\Services\Audit\SettingsActivity;
use App\Settings\NavigationSettings;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use LogicException;
use ReflectionClass;
use ReflectionNamedType;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;
use Spatie\LaravelSettings\Settings;

final class RuntimeSettings
{
    public const MAX_VERSION = 9007199254740990;

    public function __construct(private readonly RuntimeSettingsValidator $validator) {}

    /**
     * @template T of Settings
     *
     * @param  class-string<T>  $class
     * @return T
     */
    public function read(string $class): Settings
    {
        $values = SettingsRepositoryFactory::create()->getPropertiesInGroup($class::group());
        // Validate raw JSON types before typed-property hydration can coerce data.
        $properties = (new ReflectionClass($class))->getProperties(\ReflectionProperty::IS_PUBLIC);
        $expected = [];
        foreach ($properties as $property) {
            if ($property->isStatic()) {
                continue;
            }
            $name = $property->getName();
            $expected[] = $name;
            $type = $property->getType();
            abort_unless($type instanceof ReflectionNamedType && array_key_exists($name, $values), 503, 'Runtime settings are unavailable.');
            $value = $values[$name];
            abort_unless(($value === null && $type->allowsNull()) || match ($type->getName()) {
                'bool' => is_bool($value), 'int' => is_int($value), 'string' => is_string($value), 'array' => is_array($value) && array_is_list($value) && (($class === NavigationSettings::class && $name === 'tree') || array_filter($value, fn ($item) => ! is_string($item)) === []), default => false,
            }, 503, 'Runtime settings are unavailable.');
        }
        abort_unless(count($expected) === count($values), 503, 'Runtime settings are unavailable.');
        $settings = new $class($values);
        $this->validator->validate($settings);

        return $settings;
    }

    /** @return array{version:int,recovery_epoch:int,invitation_epoch:int} */
    public function revision(string $domain, bool $lock = false): array
    {
        $query = DB::table('settings_revisions')->useWritePdo()->where('domain', $domain);

        return $this->readRevision($lock ? $query->lockForUpdate() : $query);
    }

    /** @return array{version:int,recovery_epoch:int,invitation_epoch:int} */
    public function sharedRevision(string $domain): array
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);

        return $this->readRevision(DB::table('settings_revisions')->useWritePdo()->where('domain', $domain)->sharedLock());
    }

    /** @return array{version:int,recovery_epoch:int,invitation_epoch:int} */
    private function readRevision(Builder $query): array
    {
        $row = $query->first();
        abort_unless($row !== null, 503, 'Runtime settings are unavailable.');
        $result = ['version' => (int) $row->version, 'recovery_epoch' => (int) $row->recovery_epoch, 'invitation_epoch' => (int) $row->invitation_epoch];
        abort_if(min($result) < 1 || max($result) > self::MAX_VERSION, 503, 'Runtime settings are unavailable.');

        return $result;
    }

    /** @param array<string,int> $epochs */
    public function advance(string $domain, int $expected, array $epochs = []): int
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        abort_if($expected >= self::MAX_VERSION || max([1, ...array_values($epochs)]) > self::MAX_VERSION, 503, 'Runtime settings are unavailable.');
        abort_unless(DB::table('settings_revisions')->where('domain', $domain)->where('version', $expected)->update(['version' => $expected + 1, 'updated_at' => now(), ...$epochs]) === 1, 409, 'Settings changed. Reload current settings.');

        return $expected + 1;
    }

    /** @param array<string,mixed> $values */
    public function save(Settings $settings, array $values): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $settings->fill($values);
        $this->validator->validate($settings);
        $settings->save();
    }

    /** @param array<string,mixed> $before @param array<string,mixed> $after */
    public function audit(User $actor, string $domain, int $version, array $before, array $after): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        app(SettingsActivity::class)->changed($actor, 'settings_runtime', $version, $before, $after, $domain);
    }
}

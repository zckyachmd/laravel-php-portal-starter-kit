<?php

namespace App\Services\Modules\Addons;

use App\Enums\Modules\AddonKey;
use InvalidArgumentException;

/** Empty by default. An incomplete add-on has no runtime descriptor or activation authority. */
final class AddonRuntimeRegistry
{
    /** @var array<string,AddonRuntimeAdapter> */
    private array $adapters = [];

    /** @param list<AddonRuntimeAdapter> $adapters */
    public function __construct(array $adapters = [])
    {
        foreach ($adapters as $adapter) {
            $key = $adapter->key()->value;
            if (isset($this->adapters[$key]) || $adapter->settingsClass()::group() !== $key) {
                throw new InvalidArgumentException('Invalid optional add-on registration.');
            }
            $this->adapters[$key] = $adapter;
        }
    }

    public function find(AddonKey $key): ?AddonRuntimeAdapter
    {
        return $this->adapters[$key->value] ?? null;
    }

    public function require(AddonKey $key): AddonRuntimeAdapter
    {
        $adapter = $this->find($key);
        abort_unless($adapter !== null, 404);

        return $adapter;
    }
}

<?php

namespace App\Support\Installation;

use App\Enums\Installation\TeamsMode;
use RuntimeException;

/** The committed manifest is the sole intended profile; cached Laravel config must agree. */
final class ProductProfile
{
    public const SUPPORTED_SCHEMA_CONTRACT = 5;

    public const TEMPLATE_PRODUCT_ID = '5962789d-82f3-4db8-b78a-4c15e04ff2d6';

    /** @return array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} */
    public static function read(string $path): array
    {
        $raw = @file_get_contents($path, false, null, 0, 4097);
        throw_unless(is_string($raw) && strlen($raw) <= 4096, RuntimeException::class, 'Product manifest is missing or oversized. Restore the committed product.json.');

        return self::parse($raw);
    }

    /** @return array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} */
    public static function parse(string $raw): array
    {
        // A bounded flat JSON object of canonical ASCII string and integer tokens only.
        // Tokenizing before decoding rejects duplicate keys, including escaped key spellings.
        $invalid = 'Product manifest is invalid. Check the committed product.json.';
        throw_unless(strlen($raw) <= 4096 && preg_match('/\A[ \t\r\n]*\{/', $raw, $start) === 1, RuntimeException::class, $invalid);
        $offset = strlen($start[0]);
        $seen = [];
        for ($i = 0; $i < 4; $i++) {
            throw_unless(preg_match('/\G[ \t\r\n]*"([a-z_]+)"[ \t\r\n]*:[ \t\r\n]*(?:"[a-z0-9_-]+"|[0-9]+)[ \t\r\n]*([,}])/', $raw, $part, 0, $offset) === 1, RuntimeException::class, $invalid);
            throw_if(isset($seen[$part[1]]) || ! in_array($part[1], ['manifest_version', 'product_id', 'teams_mode', 'schema_contract'], true), RuntimeException::class, $invalid);
            $seen[$part[1]] = true;
            $offset += strlen($part[0]);
            throw_unless($part[2] === ($i === 3 ? '}' : ','), RuntimeException::class, $invalid);
        }
        throw_unless(trim(substr($raw, $offset), " \t\r\n") === '', RuntimeException::class, $invalid);
        try {
            $data = json_decode($raw, true, 4, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new RuntimeException($invalid);
        }
        throw_unless(is_array($data) && ($data['manifest_version'] ?? null) === 1
            && is_string($data['product_id'] ?? null) && preg_match('/\A[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/D', $data['product_id']) === 1
            && is_string($data['teams_mode'] ?? null) && TeamsMode::tryFrom($data['teams_mode']) !== null
            && is_int($data['schema_contract'] ?? null) && $data['schema_contract'] >= 1 && $data['schema_contract'] <= 32767,
            RuntimeException::class, $invalid);

        return ['manifest_version' => 1, 'product_id' => $data['product_id'], 'teams_mode' => $data['teams_mode'], 'schema_contract' => $data['schema_contract']];
    }

    /** @return array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} */
    public static function readConfigured(string $path): array
    {
        throw_unless(is_file($path) && ! is_link($path), RuntimeException::class, 'Product is not configured. Run product:configure --derive in a fresh source checkout.');
        $profile = self::read($path);
        throw_if($profile['product_id'] === self::TEMPLATE_PRODUCT_ID, RuntimeException::class, 'Product is not configured. Run product:configure --derive in a fresh source checkout.');
        throw_unless($profile['schema_contract'] === self::SUPPORTED_SCHEMA_CONTRACT, RuntimeException::class, 'The product manifest schema contract is not supported by this release.');

        return $profile;
    }

    /** @return array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} */
    public static function template(string $path): array
    {
        $profile = self::read($path);
        throw_unless($profile['product_id'] === self::TEMPLATE_PRODUCT_ID && $profile['teams_mode'] === TeamsMode::TeamWorkspace->value && $profile['schema_contract'] === self::SUPPORTED_SCHEMA_CONTRACT, RuntimeException::class, 'Starter product template is invalid. Restore the reviewed product.example.json.');

        return $profile;
    }

    /** @return array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} */
    public static function current(): array
    {
        $profile = self::readConfigured(base_path('product.json'));
        throw_unless(config('product') === $profile, RuntimeException::class, 'The product manifest differs from loaded configuration. Restart the reviewed product release.');

        return $profile;
    }

    public static function teamsMode(): TeamsMode
    {
        return TeamsMode::from(self::current()['teams_mode']);
    }

    public static function schemaContract(): int
    {
        return self::current()['schema_contract'];
    }

    /** @param array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} $profile */
    public static function fingerprint(array $profile): string
    {
        return hash('sha256', "portal-product-identity-v1\0".json_encode([$profile['manifest_version'], $profile['product_id'], $profile['teams_mode']], JSON_THROW_ON_ERROR));
    }
}

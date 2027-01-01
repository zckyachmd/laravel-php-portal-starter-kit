<?php

use App\Support\Installation\ProductProfile;

it('normalizes the immutable product fingerprint independently of order and release contract', function (): void {
    $a = ProductProfile::parse('{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"team_workspace","schema_contract":5}');
    $b = ProductProfile::parse("{\n \"schema_contract\":6, \"teams_mode\":\"team_workspace\", \"product_id\":\"018f0000-0000-7000-8000-000000000001\", \"manifest_version\":1 \n}");
    expect(ProductProfile::fingerprint($a))->toBe(ProductProfile::fingerprint($b))
        ->and(ProductProfile::fingerprint($a))->not->toBe(ProductProfile::fingerprint([...$a, 'teams_mode' => 'single_workspace']))
        ->and(ProductProfile::fingerprint($a))->not->toBe(ProductProfile::fingerprint([...$a, 'product_id' => '018f0000-0000-7000-8000-000000000002']));
});

it('rejects invalid or ambiguous product manifests', function (string $input): void {
    expect(fn () => ProductProfile::parse($input))->toThrow(RuntimeException::class);
})->with([
    '', '{}', '[]', str_repeat(' ', 4097),
    '{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"team_workspace","schema_contract":5,"schema_contract":5}',
    '{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"team_workspace","schema_contract":true}',
    '{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"team_workspace","schema_contract":"5"}',
    '{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"bad_mode","schema_contract":5}',
    '{"manifest_version":1,"product_id":"not-a-uuid","teams_mode":"team_workspace","schema_contract":5}',
    '{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"team_workspace","schema_contract":5,"extra":1}',
    '{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000001","teams_mode":"team_workspace","schema_\\u0063ontract":5}',
]);

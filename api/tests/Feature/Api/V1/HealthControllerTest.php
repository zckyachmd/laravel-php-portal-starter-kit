<?php

use Symfony\Component\Yaml\Yaml;

test('the public liveness response matches the v1 OpenAPI contract', function () {
    $path = '/api/v1/health';
    $contract = Yaml::parseFile(base_path('../contracts/openapi/v1.yaml'));
    $operation = $contract['paths'][$path]['get'];
    $expectedResponse = $operation['responses'][200];
    $schema = $expectedResponse['content']['application/json']['schema'];

    expect($operation['security'])->toBe([]);
    expect($schema['additionalProperties'])->toBeFalse();
    expect($schema['required'])->toBe(['status']);

    $response = $this->get($path, ['Accept' => 'text/html']);

    $response->assertOk()
        ->assertHeader('Content-Type', 'application/json')
        ->assertHeaderMissing('Set-Cookie')
        ->assertExactJson(['status' => $schema['properties']['status']['const']]);

    expect($response->headers->get('Cache-Control'))
        ->toMatch('/'.$expectedResponse['headers']['Cache-Control']['schema']['pattern'].'/');
});

test('liveness rejects writes with a JSON 405 even for browser requests', function () {
    $this->post('/api/v1/health', [], ['Accept' => 'text/html'])
        ->assertStatus(405)
        ->assertHeader('Content-Type', 'application/json');
});

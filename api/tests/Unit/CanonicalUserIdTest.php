<?php

use App\Support\CanonicalUserId;
use Illuminate\Support\Str;

it('accepts only canonical lowercase UUIDv7 account identities', function (): void {
    $id = (string) Str::uuid7();
    expect(CanonicalUserId::valid($id))->toBeTrue()
        ->and(CanonicalUserId::parse($id))->toBe($id);
    foreach ([null, 123, '123', strtoupper($id), (string) Str::uuid(), 'not-a-uuid'] as $invalid) {
        expect(CanonicalUserId::valid($invalid))->toBeFalse();
    }
});

<?php

use App\Models\User;
use App\Services\Auth\PasswordRules;
use App\Services\Auth\PortalLoginRateLimiter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\LoginRateLimiter;

uses(RefreshDatabase::class);

it('uses the same existing account identifier for native Fortify and both login aliases', function (): void {
    $user = User::factory()->create([
        'username' => 'sample.handle',
        'email' => 'sample@example.test',
    ]);
    $limiter = app(LoginRateLimiter::class);
    expect($limiter)->toBeInstanceOf(PortalLoginRateLimiter::class);
    foreach (['SAMPLE.HANDLE', 'SAMPLE@EXAMPLE.TEST'] as $identifier) {
        $request = Request::create('/api/v1/auth/login', 'POST', ['identifier' => $identifier], server: ['REMOTE_ADDR' => '127.0.0.1']);
        expect($limiter->throttleKeyFor($request))->toBe('user:'.$user->getKey().'|127.0.0.1');
    }
});

it('retains the native Laravel password rule for both ordinary and bootstrap password creation', function (): void {
    $rules = PasswordRules::newPassword();
    expect($rules)->toHaveCount(4)
        ->and($rules[0])->toBe('required')
        ->and($rules[1])->toBe('string')
        ->and($rules[2])->toBeInstanceOf(Password::class)
        ->and($rules[3])->toBe('confirmed');
});

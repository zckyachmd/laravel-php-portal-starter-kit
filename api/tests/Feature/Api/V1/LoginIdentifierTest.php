<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Laravel\Fortify\LoginRateLimiter;

uses(RefreshDatabase::class);

it('uses the same existing account identifier for native Fortify and both login aliases', function (): void {
    $user = User::factory()->create([
        'username' => 'sample.handle',
        'email' => 'sample@example.test',
    ]);
    $limiter = app(LoginRateLimiter::class);
    foreach (['SAMPLE.HANDLE', 'SAMPLE@EXAMPLE.TEST'] as $identifier) {
        $request = Request::create('/api/v1/auth/login', 'POST', ['identifier' => $identifier], server: ['REMOTE_ADDR' => '127.0.0.1']);
        expect($limiter->throttleKeyFor($request))->toBe('user:'.$user->getKey().'|127.0.0.1');
    }
});

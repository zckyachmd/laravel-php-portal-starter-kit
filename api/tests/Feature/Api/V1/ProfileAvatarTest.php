<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Models\UserProfileMedia;
use App\Services\Account\ProfileAvatar;
use App\Services\Auth\PortalSession;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

function avatarFixture(bool $console = true): User
{
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('profile-avatar-test-secret')]);
    if ($console) {
        $user->givePermissionTo('admin.console.enter');
    }

    return $user;
}

function avatarInput(User $user, ?string $image, ?string $revision, array $extra = []): array
{
    return ['name' => $user->name, 'username' => $user->username, 'email' => $user->email, 'avatar' => ['image' => $image, 'expected_revision' => $revision], ...$extra];
}

function avatarCrop(int $size = ProfileAvatar::WIDTH, string $format = 'png', int $color = 55): string
{
    $image = imagecreatetruecolor($size, $size);
    imagefill($image, 0, 0, imagecolorallocate($image, $color, 110, 150));
    ob_start();
    if ($format === 'jpeg') {
        imagejpeg($image, null, 90);
    } elseif ($format === 'webp') {
        imagewebp($image, null, 85);
    } else {
        imagepng($image);
    }

    return (string) ob_get_clean();
}

it('reports raster capability independently and fails closed when decoding is unavailable while allowing removal', function (): void {
    $user = avatarFixture();
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    setRuntimeFixture('profile', ['cover_upload_enabled' => false]);
    $capable = app(ProfileAvatar::class)->canUpload();
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('avatar', ['custom' => false, 'revision' => null, 'upload_available' => $capable])->assertJsonPath('cover.upload_available', false);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('user.avatar_revision', null);
    $this->patchJson('/api/v1/account/profile', avatarInput($user, null, null))->assertOk()->assertJsonPath('avatar.revision', null)->assertJsonPath('profile_updated_at', null);
    $this->assertDatabaseCount('user_profile_media', 0);
    if (! $capable) {
        $this->patchJson('/api/v1/account/profile', avatarInput($user, 'YQ==', null))->assertForbidden();
        $old = (string) Str::uuid();
        UserProfileMedia::query()->create(['user_id' => $user->id, 'avatar_revision' => $old, 'avatar_image' => base64_encode('synthetic persisted crop fixture')]);
        $this->patchJson('/api/v1/account/profile', avatarInput($user, null, $old))->assertOk()->assertJsonPath('avatar.custom', false);
        $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'avatar_image' => null]);
    }
});

it('stores only the canonical private normalized avatar, returns revision to its admitted owner and removes old assets atomically', function (): void {
    if (! app(ProfileAvatar::class)->canUpload()) {
        $this->markTestSkipped('GD avatar support unavailable.');
    }
    $user = avatarFixture();
    $path = '/api/v1/account/profile';
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $source = avatarCrop().'SYNTHETIC_ORIGINAL_TRAILER';
    $response = $this->patchJson($path, avatarInput($user, base64_encode($source), null, ['name' => 'Avatar fixture renamed']))->assertOk()->assertJsonPath('avatar.custom', true)->assertJsonMissingPath('avatar.image')->assertJsonPath('name', 'Avatar fixture renamed');
    $revision = $response->json('avatar.revision');
    expect($revision)->toBeString();
    expect($response->json('profile_updated_at'))->not->toBeNull();
    $rendered = $this->get($path.'/avatar?revision='.$revision)->assertOk()->assertHeader('Content-Type', 'image/jpeg')->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('X-Portal-Url-Prefix');
    expect($rendered->headers->get('Cache-Control'))->toContain('no-store');
    $bytes = $rendered->getContent();
    expect($bytes)->not->toContain('SYNTHETIC_ORIGINAL_TRAILER')->not->toBe($source);
    $header = getimagesizefromstring($bytes);
    expect([$header[0], $header[1], $header[2]])->toBe([256, 256, IMAGETYPE_JPEG]);
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'avatar_revision' => $revision, 'avatar_image' => base64_encode($bytes)]);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('user.avatar_revision', $revision);
    $other = avatarFixture();
    $this->actingAs($other, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($other)]);
    $this->getJson($path.'/avatar?revision='.$revision)->assertNotFound()->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('user.avatar_revision', null);
    $this->actingAs($user->fresh(), 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $replacement = $this->patchJson($path, avatarInput($user->fresh(), base64_encode(avatarCrop(format: 'jpeg', color: 180)), $revision))->assertOk();
    $second = $replacement->json('avatar.revision');
    expect($second)->not->toBe($revision);
    $this->getJson($path.'/avatar?revision='.$revision)->assertNotFound();
    if (function_exists('imagewebp') && (gd_info()['WebP Support'] ?? false)) {
        $third = $this->patchJson($path, avatarInput($user->fresh(), base64_encode(avatarCrop(format: 'webp', color: 77)), $second))->assertOk()->json('avatar.revision');
        $this->getJson($path.'/avatar?revision='.$second)->assertNotFound();
        $second = $third;
    }
    $removed = $this->patchJson($path, avatarInput($user->fresh(), null, $second))->assertOk()->assertJsonPath('avatar.custom', false)->json('avatar.revision');
    expect($removed)->not->toBe($second);
    $this->getJson($path.'/avatar?revision='.$second)->assertNotFound();
    $this->getJson($path.'/avatar?revision='.$removed)->assertNotFound();
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('user.avatar_revision', null);
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'avatar_revision' => $removed, 'avatar_image' => null]);
    $user->delete();
    $this->assertDatabaseMissing('user_profile_media', ['user_id' => $user->id]);
});

it('preserves all profile changes on invalid, oversized, stale or unproven avatar draft and never accepts a different account target', function (): void {
    if (! app(ProfileAvatar::class)->canUpload()) {
        $this->markTestSkipped('GD avatar support unavailable.');
    }
    $user = avatarFixture();
    $path = '/api/v1/account/profile';
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $source = base64_encode(avatarCrop());
    $saved = $this->patchJson($path, avatarInput($user, $source, null))->assertOk()->json('avatar.revision');
    foreach (['invalid!', base64_encode(avatarCrop(100)), base64_encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'https://example.test/avatar.jpg', str_repeat('A', ProfileAvatar::MAX_BASE64 + 1)] as $image) {
        $this->patchJson($path, avatarInput($user, $image, $saved, ['name' => 'Should not change']))->assertUnprocessable()->assertJsonValidationErrors('avatar.image');
    }
    $this->travel(61)->seconds();
    $this->patchJson($path, avatarInput($user, null, null, ['name' => 'Should not change', 'cover' => ['template' => 'warm-grid', 'image' => null, 'expected_revision' => null]]))->assertConflict();
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'cover_revision' => null]);
    $this->patchJson($path, avatarInput($user, null, $saved, ['avatar' => ['image' => null, 'expected_revision' => $saved, 'user_id' => 999]]))->assertUnprocessable();
    $this->patchJson($path, avatarInput($user, null, $saved, ['avatar' => ['image' => null]]))->assertUnprocessable();
    $this->travel(61)->seconds();
    $this->patchJson($path, avatarInput($user, null, $saved, ['email' => 'new-avatar@example.test', 'name' => 'Should not change']))->assertStatus(423);
    expect($user->fresh()->name)->toBe($user->name);
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'avatar_revision' => $saved]);
    $this->get($path.'/avatar?revision='.$saved)->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'profile-avatar-test-secret'])->assertCreated();
    Notification::shouldReceive('send')->once()->andThrow(new RuntimeException('Synthetic mail failure'));
    $this->withoutExceptionHandling();
    expect(fn () => $this->patchJson($path, avatarInput($user, null, $saved, ['email' => 'new-avatar@example.test', 'name' => 'Should not change'])))->toThrow(RuntimeException::class, 'Synthetic mail failure');
    $this->withExceptionHandling();
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'avatar_revision' => $saved]);
    expect($user->fresh()->name)->toBe($user->name);
});

it('does not expose the saved avatar revision or media to the restricted account session', function (): void {
    $user = avatarFixture(console: false);
    $revision = (string) Str::uuid();
    UserProfileMedia::query()->create(['user_id' => $user->id, 'avatar_revision' => $revision, 'avatar_image' => base64_encode('synthetic fixture')]);
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'access_required')->assertJsonPath('user.avatar_revision', null);
    $this->getJson('/api/v1/account/profile/avatar?revision='.$revision)->assertForbidden()->assertHeader('Cache-Control', 'no-store, private');
    $this->patchJson('/api/v1/account/profile', avatarInput($user, null, $revision))->assertForbidden();
});

it('allows own avatar in an eligible Team-only workspace without granting application access', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace || ! app(ProfileAvatar::class)->canUpload()) {
        $this->markTestSkipped('Team workspace and raster capability are required.');
    }
    $user = avatarFixture(console: false);
    $team = Team::create(['name' => 'Avatar team fixture', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => true]);
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace')->assertJsonPath('user.avatar_revision', null);
    $revision = $this->patchJson('/api/v1/account/profile', avatarInput($user, base64_encode(avatarCrop()), null))->assertOk()->assertJsonPath('avatar.custom', true)->json('avatar.revision');
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace')->assertJsonPath('user.avatar_revision', $revision);
    $this->get('/api/v1/account/profile/avatar?revision='.$revision)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
    $this->getJson('/api/v1/users/'.$user->id)->assertForbidden();
});

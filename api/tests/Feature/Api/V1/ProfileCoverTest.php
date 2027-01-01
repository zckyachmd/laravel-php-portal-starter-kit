<?php

use App\Models\User;
use App\Models\UserProfileMedia;
use App\Services\Account\ProfileCover;
use App\Services\Auth\PortalSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

function coverFixture(): User
{
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('profile-cover-test-secret')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));

    return $user;
}

function coverInput(User $user, array $cover, ?string $name = null, ?string $email = null): array
{
    return ['name' => $name ?? $user->name, 'username' => $user->username, 'email' => $email ?? $user->email, 'cover' => $cover];
}

function coverImage(int $width = ProfileCover::WIDTH, int $height = ProfileCover::HEIGHT, string $format = 'png'): string
{
    $image = imagecreatetruecolor($width, $height);
    imagefill($image, 0, 0, imagecolorallocate($image, 60, 110, 150));
    ob_start();
    if ($format === 'webp') {
        imagewebp($image, null, 85);
    } elseif ($format === 'jpeg') {
        imagejpeg($image, null, 85);
    } else {
        imagepng($image);
    }

    return (string) ob_get_clean();
}

it('projects the configured profile upload capability and retains template editing', function (): void {
    $user = coverFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    setRuntimeFixture('profile', ['cover_upload_enabled' => true]);
    $supported = extension_loaded('gd') && function_exists('imagecreatefromstring') && function_exists('imagejpeg');
    expect(app(ProfileCover::class)->canUpload())->toBe($supported);
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('cover.upload_available', $supported);
    setRuntimeFixture('profile', ['cover_upload_enabled' => false]);
    expect(app(ProfileCover::class)->canUpload())->toBeFalse();
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('cover.upload_available', false);
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'warm-grid', 'image' => null, 'expected_revision' => null]))->assertOk()->assertJsonPath('cover.template', 'warm-grid');
});

it('persists template choices for exactly one account and rejects a stale draft atomically', function (): void {
    $user = coverFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('cover.template', ProfileCover::DEFAULT_TEMPLATE)->assertJsonPath('cover.custom', false)->assertJsonPath('cover.revision', null);
    $saved = $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'warm-grid', 'image' => null, 'expected_revision' => null]))->assertOk()
        ->assertJsonPath('cover.template', 'warm-grid')->assertJsonPath('cover.custom', false);
    $revision = $saved->json('cover.revision');
    expect($revision)->toBeString();
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => null], 'Incorrect'))->assertStatus(409);
    expect($user->fresh()->name)->toBe($user->name);
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'cover_template' => 'warm-grid', 'cover_revision' => $revision, 'cover_image' => null]);
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'unknown', 'image' => null, 'expected_revision' => $revision]))->assertUnprocessable();
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => $revision, 'user_id' => 7]))->assertUnprocessable();
    $this->getJson('/api/v1/account/profile/cover?revision='.$revision)->assertNotFound();
    $user->delete();
    $this->assertDatabaseMissing('user_profile_media', ['user_id' => $user->id]);
});

it('stores only a normalized private cropped image, rejects mismatched revisions and supports replacement', function (): void {
    if (! app(ProfileCover::class)->canUpload()) {
        $this->markTestSkipped('GD custom cover support is unavailable.');
    }
    $user = coverFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $source = coverImage();
    $saved = $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'slate-contour', 'image' => base64_encode($source), 'expected_revision' => null]))->assertOk()->assertJsonPath('cover.custom', true)->assertJsonMissingPath('cover.image');
    $revision = $saved->json('cover.revision');
    $rendered = $this->get('/api/v1/account/profile/cover?revision='.$revision)->assertOk()->assertHeader('Content-Type', 'image/jpeg')->assertHeader('X-Content-Type-Options', 'nosniff');
    expect($rendered->headers->get('Cache-Control'))->toContain('no-store');
    $bytes = $rendered->getContent();
    expect($bytes)->not->toBe($source);
    $metadata = getimagesizefromstring($bytes);
    expect($metadata[0])->toBe(1440)->and($metadata[1])->toBe(240)->and($metadata[2])->toBe(IMAGETYPE_JPEG);
    expect(strlen($bytes))->toBeLessThanOrEqual(ProfileCover::MAX_BYTES);
    $other = coverFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($other)])->actingAs($other, 'web');
    $this->getJson('/api/v1/account/profile/cover?revision='.$revision)->assertNotFound();
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('cover.custom', false);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    if (function_exists('imagewebp') && (gd_info()['WebP Support'] ?? false)) {
        $webp = coverImage(ProfileCover::WIDTH, ProfileCover::HEIGHT, 'webp');
        $replacement = $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => base64_encode($webp), 'expected_revision' => $revision]))->assertOk()->assertJsonPath('cover.custom', true);
        $this->getJson('/api/v1/account/profile/cover?revision='.$revision)->assertNotFound();
        $revision = $replacement->json('cover.revision');
        $this->get('/api/v1/account/profile/cover?revision='.$revision)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
    }
    setRuntimeFixture('profile', ['cover_upload_enabled' => false]);
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('cover.upload_available', false)->assertJsonPath('cover.custom', true);
    $this->get('/api/v1/account/profile/cover?revision='.$revision)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => $revision]))->assertOk()->assertJsonPath('cover.custom', false);
    $this->getJson('/api/v1/account/profile/cover?revision='.$revision)->assertNotFound();
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'cover_template' => 'monolith', 'cover_image' => null]);
});

it('retains previous cover and name on invalid input or failed email proof and allows templates when upload is disabled', function (): void {
    $user = coverFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $saved = $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'warm-grid', 'image' => null, 'expected_revision' => null]))->assertOk();
    $revision = $saved->json('cover.revision');
    if (app(ProfileCover::class)->canUpload()) {
        foreach (['invalid!', base64_encode(coverImage(100, 100)), base64_encode('not an image')] as $image) {
            $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => $image, 'expected_revision' => $revision], 'Incorrect'))->assertUnprocessable()->assertJsonValidationErrors('cover.image');
        }
    }
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => str_repeat('A', ProfileCover::MAX_BASE64 + 1), 'expected_revision' => $revision], 'Incorrect'))->assertUnprocessable()->assertJsonValidationErrors('cover.image');
    setRuntimeFixture('profile', ['cover_upload_enabled' => false]);
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('cover.upload_available', false);
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => 'YQ==', 'expected_revision' => $revision], 'Incorrect'))->assertForbidden();
    $this->travel(61)->seconds();
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => $revision], 'Incorrect', 'cover-proof@example.test'))->assertStatus(423);
    expect($user->fresh()->name)->toBe($user->name);
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'cover_template' => 'warm-grid', 'cover_revision' => $revision]);
    $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'horizon-arc', 'image' => null, 'expected_revision' => $revision]))->assertOk()->assertJsonPath('cover.template', 'horizon-arc');
});

it('rolls back cover and profile identity when pending-email write fails, then saves real pending change with new cover', function (): void {
    $user = coverFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $saved = $this->patchJson('/api/v1/account/profile', coverInput($user, ['template' => 'warm-grid', 'image' => null, 'expected_revision' => null]))->assertOk();
    $revision = $saved->json('cover.revision');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'profile-cover-test-secret'])->assertCreated();
    $input = coverInput($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => $revision], 'Renamed with cover', 'cover-pending@example.test');
    Notification::shouldReceive('send')->once()->andThrow(new RuntimeException('Synthetic notification failure'));
    $this->withoutExceptionHandling();
    expect(fn () => $this->patchJson('/api/v1/account/profile', $input))->toThrow(RuntimeException::class, 'Synthetic notification failure');
    $this->withExceptionHandling();
    $this->assertDatabaseHas('user_profile_media', ['user_id' => $user->id, 'cover_template' => 'warm-grid', 'cover_revision' => $revision]);
    expect($user->fresh()->name)->toBe($user->name)->and($user->fresh()->pending_email)->toBeNull();
    Notification::fake();
    $this->patchJson('/api/v1/account/profile', $input)->assertOk()->assertJsonPath('cover.template', 'monolith')->assertJsonPath('name', 'Renamed with cover')->assertJsonPath('email', $user->email)->assertJsonPath('pending_email', 'cover-pending@example.test');
    expect(UserProfileMedia::query()->whereKey($user->id)->count())->toBe(1);
});

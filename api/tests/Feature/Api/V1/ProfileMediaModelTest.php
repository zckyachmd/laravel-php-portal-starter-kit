<?php

use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserProfileMedia;
use App\Services\Account\ProfileAvatar;
use App\Services\Account\ProfileCover;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

it('uses one UUID keyed media row, hides both images and keeps independent timestamps and CAS', function (): void {
    $user = User::factory()->create();
    $avatarRevision = (string) Str::uuid();
    $coverRevision = (string) Str::uuid();
    $created = '2025-01-01 01:02:03';
    $updated = '2025-01-02 01:02:03';
    UserProfileMedia::query()->create([
        'user_id' => $user->id,
        'avatar_revision' => $avatarRevision, 'avatar_image' => base64_encode('avatar fixture'),
        'avatar_created_at' => $created, 'avatar_updated_at' => $updated,
        'cover_revision' => $coverRevision, 'cover_image' => base64_encode('cover fixture'), 'cover_template' => 'warm-grid',
        'cover_created_at' => $created, 'cover_updated_at' => $updated,
    ]);
    $media = UserProfileMedia::query()->whereKey([$user->id])->sole();
    expect($media->user->id)->toBe($user->id)
        ->and(array_key_exists('avatar_image', $media->toArray()))->toBeFalse()
        ->and(array_key_exists('cover_image', $media->toArray()))->toBeFalse()
        ->and($media->avatar_created_at)->toBeInstanceOf(DateTimeImmutable::class)
        ->and($media->cover_updated_at)->toBeInstanceOf(DateTimeImmutable::class);
    expect((new UserPreference)->getKeyType())->toBe('string');
    $avatar = app(ProfileAvatar::class);
    $cover = app(ProfileCover::class);
    DB::transaction(function () use ($user, $avatar, $cover, $avatarRevision, $coverRevision, $created, $updated): void {
        User::query()->whereKey($user->id)->lockForUpdate()->sole();
        expect($avatar->apply($user, ['image' => null, 'expected_revision' => $avatarRevision]))->toBeTrue();
        $afterAvatar = DB::table('user_profile_media')->where('user_id', $user->id)->sole();
        expect($afterAvatar->avatar_created_at)->toBe($created)
            ->and($afterAvatar->avatar_updated_at)->not->toBe($updated)
            ->and($afterAvatar->avatar_revision)->not->toBe($avatarRevision)
            ->and($afterAvatar->avatar_image)->toBeNull()
            ->and($afterAvatar->cover_created_at)->toBe($created)
            ->and($afterAvatar->cover_updated_at)->toBe($updated)
            ->and($afterAvatar->cover_revision)->toBe($coverRevision)
            ->and($afterAvatar->cover_image)->toBe(base64_encode('cover fixture'));
        expect(fn () => $avatar->apply($user, ['image' => null, 'expected_revision' => $avatarRevision]))->toThrow(HttpException::class);
        expect($cover->apply($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => $coverRevision]))->toBeTrue();
        $afterCover = DB::table('user_profile_media')->where('user_id', $user->id)->sole();
        expect($afterCover->avatar_revision)->toBe($afterAvatar->avatar_revision)
            ->and($afterCover->avatar_updated_at)->toBe($afterAvatar->avatar_updated_at)
            ->and($afterCover->avatar_created_at)->toBe($created)
            ->and($afterCover->cover_created_at)->toBe($created)
            ->and($afterCover->cover_updated_at)->not->toBe($updated)
            ->and($afterCover->cover_revision)->not->toBe($coverRevision)
            ->and($afterCover->cover_image)->toBeNull();
        expect(fn () => $cover->apply($user, ['template' => 'monolith', 'image' => null, 'expected_revision' => $coverRevision]))->toThrow(HttpException::class);
    });
    expect(UserProfileMedia::query()->count())->toBe(1);
});

it('reads the current cover revision and image from the writer rather than a stale replica', function (): void {
    $previous = DB::getDefaultConnection();
    config(['database.connections.profile_media_probe' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '', 'foreign_key_constraints' => true]]);
    $connection = DB::connection('profile_media_probe');
    $replica = new PDO('sqlite::memory:');
    $writer = $connection->getPdo();
    $user = new User;
    $user->id = (string) Str::uuid();
    $revision = (string) Str::uuid();
    foreach ([$writer, $replica] as $pdo) {
        $pdo->exec('CREATE TABLE user_profile_media (user_id VARCHAR(36) PRIMARY KEY, cover_revision VARCHAR(36), cover_image TEXT, cover_template VARCHAR(24))');
        $pdo->prepare('INSERT INTO user_profile_media VALUES (?, ?, ?, ?)')->execute([$user->id, $pdo === $writer ? $revision : (string) Str::uuid(), base64_encode('image fixture'), 'warm-grid']);
    }
    $connection->setReadPdo($replica);
    DB::setDefaultConnection('profile_media_probe');
    try {
        expect($connection->getReadPdo())->toBe($replica);
        expect(app(ProfileCover::class)->currentImage($user, $revision))->toBe('image fixture');
    } finally {
        DB::setDefaultConnection($previous);
        DB::purge('profile_media_probe');
    }
});

<?php

namespace App\Services\Account;

use App\Models\User;
use App\Models\UserProfileAvatar;
use Illuminate\Support\Str;

final class ProfileAvatar
{
    public const MAX_BYTES = 524288;

    public const MAX_BASE64 = 699052;

    public const WIDTH = 256;

    public const HEIGHT = 256;

    public function canUpload(): bool
    {
        return ProfileRaster::capable();
    }

    /** @return array{custom:bool,revision:?string,upload_available:bool} */
    public function metadata(User $user): array
    {
        $avatar = $this->find($user);

        return [
            'custom' => $avatar?->image !== null,
            'revision' => $avatar?->revision,
            'upload_available' => $this->canUpload(),
        ];
    }

    public function savedRevision(User $user): ?string
    {
        // The session descriptor needs only the current revision, not raster bytes.
        return UserProfileAvatar::query()->useWritePdo()->whereKey($user->getKey())->whereNotNull('image')->value('revision');
    }

    /** @return array{image:?string,expected_revision:?string} */
    public function prepare(?string $image, ?string $expectedRevision): array
    {
        abort_if($image !== null && ! $this->canUpload(), 403, 'Profile avatar uploads are unavailable.');

        return [
            'image' => $image === null ? null : ProfileRaster::normalize($image, self::WIDTH, self::HEIGHT, self::MAX_BYTES, self::MAX_BASE64, 'avatar.image'),
            'expected_revision' => $expectedRevision,
        ];
    }

    /** Caller holds the authenticated user row lock in the profile transaction.
     * @param  array{image:?string,expected_revision:?string}  $draft
     */
    public function apply(User $user, array $draft): bool
    {
        $current = $this->find($user);
        abort_unless($current?->revision === $draft['expected_revision'], 409, 'The avatar changed. Reload the profile before editing it again.');
        abort_if($draft['image'] !== null && ! $this->canUpload(), 403, 'Profile avatar uploads are unavailable.');
        if ($current?->image === $draft['image']) {
            return false;
        }

        UserProfileAvatar::query()->updateOrCreate(
            ['user_id' => $user->getKey()],
            ['revision' => (string) Str::uuid(), 'image' => $draft['image']],
        );

        return true;
    }

    public function currentImage(User $user, string $revision): string
    {
        $avatar = $this->find($user);
        abort_unless($avatar !== null && $avatar->revision === $revision && is_string($avatar->image), 404);
        $bytes = base64_decode($avatar->image, true);
        abort_unless(is_string($bytes) && strlen($bytes) <= self::MAX_BYTES, 404);
        $header = @getimagesizefromstring($bytes);
        abort_unless($header !== false && $header[0] === self::WIDTH && $header[1] === self::HEIGHT && $header[2] === IMAGETYPE_JPEG, 404);

        return $bytes;
    }

    private function find(User $user): ?UserProfileAvatar
    {
        return UserProfileAvatar::query()->useWritePdo()->whereKey($user->getKey())->first();
    }
}

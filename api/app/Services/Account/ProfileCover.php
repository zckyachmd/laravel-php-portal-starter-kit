<?php

namespace App\Services\Account;

use App\Models\User;
use App\Models\UserProfileMedia;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ProfileSettings;
use Illuminate\Support\Str;

final class ProfileCover
{
    public const TEMPLATES = ['slate-contour', 'warm-grid', 'horizon-arc', 'monolith'];

    public const DEFAULT_TEMPLATE = 'slate-contour';

    public const MAX_BYTES = 524288;

    public const MAX_BASE64 = 699052;

    public const WIDTH = 1440;

    public const HEIGHT = 240;

    public function canUpload(): bool
    {
        return app(RuntimeSettings::class)->read(ProfileSettings::class)->cover_upload_enabled && $this->capable();
    }

    public function capable(): bool
    {
        return ProfileRaster::capable();
    }

    /** @return array{template:string,custom:bool,revision:?string,upload_available:bool} */
    public function metadata(User $user): array
    {
        $cover = UserProfileMedia::query()->useWritePdo()->whereKey($user->getKey())
            ->whereNotNull('cover_revision')->selectRaw('cover_revision, cover_image IS NOT NULL AS custom, cover_template')->toBase()->first();

        return [
            'template' => $cover->cover_template ?? self::DEFAULT_TEMPLATE,
            'custom' => (bool) ($cover->custom ?? false),
            'revision' => $cover?->cover_revision,
            'upload_available' => $this->canUpload(),
        ];
    }

    /** @return array{template:string,image:?string,expected_revision:?string} */
    public function prepare(string $template, ?string $image, ?string $expectedRevision): array
    {
        return [
            'template' => $template,
            'image' => $image === null ? null : $this->normalize($image),
            'expected_revision' => $expectedRevision,
        ];
    }

    /**
     * Caller holds the authenticated user's row lock within the existing
     * profile transaction. A single bounded row replaces the old image atomically.
     *
     * @param  array{template:string,image:?string,expected_revision:?string}  $draft
     */
    public function apply(User $user, array $draft): bool
    {
        $current = $this->find($user);
        abort_if($draft['image'] !== null && $draft['image'] !== $current?->cover_image && ! $this->canUpload(), 403, 'Custom cover uploads are unavailable.');
        abort_unless($current?->cover_revision === $draft['expected_revision'], 409, 'The cover changed. Reload the profile before editing it again.');

        if (($current->cover_template ?? self::DEFAULT_TEMPLATE) === $draft['template']
            && $current?->cover_image === $draft['image']) {
            return false;
        }

        $now = now();
        UserProfileMedia::query()->upsert(
            [['user_id' => $user->getKey(),
                'cover_template' => $draft['template'], 'cover_image' => $draft['image'], 'cover_revision' => (string) Str::uuid(),
                'cover_created_at' => $now, 'cover_updated_at' => $now]], ['user_id'],
            ['cover_template', 'cover_image', 'cover_revision', 'cover_updated_at'],
        );

        return true;
    }

    public function currentImage(User $user, string $revision): string
    {
        $cover = $this->find($user);
        abort_unless($cover !== null && $cover->cover_revision === $revision && is_string($cover->cover_image), 404);

        $bytes = base64_decode($cover->cover_image, true);
        abort_unless(is_string($bytes) && strlen($bytes) <= self::MAX_BYTES, 404);

        return $bytes;
    }

    private function find(User $user): ?UserProfileMedia
    {
        return UserProfileMedia::query()->useWritePdo()->whereKey($user->getKey())->whereNotNull('cover_revision')->first(['cover_revision', 'cover_image', 'cover_template']);
    }

    private function normalize(string $encoded): string
    {
        abort_unless($this->canUpload(), 403, 'Custom cover uploads are unavailable.');

        return ProfileRaster::normalize($encoded, self::WIDTH, self::HEIGHT, self::MAX_BYTES, self::MAX_BASE64, 'cover.image');
    }
}

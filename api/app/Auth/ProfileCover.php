<?php

namespace App\Auth;

use App\Models\User;
use App\Models\UserProfileCover;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ProfileSettings;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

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
        return extension_loaded('gd')
            && function_exists('imagecreatefromstring')
            && function_exists('imagejpeg');
    }

    /** @return array{template:string,custom:bool,revision:?string,upload_available:bool} */
    public function metadata(User $user): array
    {
        $cover = $this->find($user);

        return [
            'template' => $cover->template ?? self::DEFAULT_TEMPLATE,
            'custom' => $cover?->image !== null,
            'revision' => $cover?->revision,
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
        abort_if($draft['image'] !== null && $draft['image'] !== $current?->image && ! $this->canUpload(), 403, 'Custom cover uploads are unavailable.');
        abort_unless($current?->revision === $draft['expected_revision'], 409, 'The cover changed. Reload the profile before editing it again.');

        if (($current->template ?? self::DEFAULT_TEMPLATE) === $draft['template']
            && $current?->image === $draft['image']) {
            return false;
        }

        UserProfileCover::query()->updateOrCreate(
            ['user_id' => $user->getKey()],
            ['template' => $draft['template'], 'image' => $draft['image'], 'revision' => (string) Str::uuid()],
        );

        return true;
    }

    public function currentImage(User $user, string $revision): string
    {
        $cover = $this->find($user);
        abort_unless($cover !== null && $cover->revision === $revision && is_string($cover->image), 404);

        $bytes = base64_decode($cover->image, true);
        abort_unless(is_string($bytes) && strlen($bytes) <= self::MAX_BYTES, 404);

        return $bytes;
    }

    private function find(User $user): ?UserProfileCover
    {
        return UserProfileCover::query()->whereKey($user->getKey())->first();
    }

    private function normalize(string $encoded): string
    {
        abort_unless($this->canUpload(), 403, 'Custom cover uploads are unavailable.');
        if (strlen($encoded) > self::MAX_BASE64) {
            $this->invalidImage();
        }

        $bytes = base64_decode($encoded, true);
        if (! is_string($bytes) || strlen($bytes) > self::MAX_BYTES || base64_encode($bytes) !== $encoded) {
            $this->invalidImage();
        }

        $header = @getimagesizefromstring($bytes);
        if ($header === false || $header[0] !== self::WIDTH || $header[1] !== self::HEIGHT
            || ! in_array($header[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            $this->invalidImage();
        }

        $source = @imagecreatefromstring($bytes);
        if ($source === false || imagesx($source) !== self::WIDTH || imagesy($source) !== self::HEIGHT) {
            $this->invalidImage();
        }

        $canvas = imagecreatetruecolor(self::WIDTH, self::HEIGHT);
        if ($canvas === false) {
            $this->invalidImage();
        }
        $white = imagecolorallocate($canvas, 255, 255, 255);
        if ($white === false) {
            $this->invalidImage();
        }
        imagefill($canvas, 0, 0, $white);
        imagecopy($canvas, $source, 0, 0, 0, 0, self::WIDTH, self::HEIGHT);

        ob_start();
        try {
            $written = imagejpeg($canvas, null, 86);
            $normalized = ob_get_contents();
        } finally {
            ob_end_clean();
        }

        if (! $written || ! is_string($normalized) || strlen($normalized) > self::MAX_BYTES) {
            $this->invalidImage();
        }

        return base64_encode($normalized);
    }

    private function invalidImage(): never
    {
        throw ValidationException::withMessages(['cover.image' => ['Use a valid 1440 × 240 JPEG, PNG or WebP cover image within the size limit.']]);
    }
}

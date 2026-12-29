<?php

namespace App\Auth;

use App\Services\Settings\RuntimeSettings;
use App\Settings\BrandingSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ApplicationBranding
{
    public const SPECS = [
        'logo' => [256, 256, 'image/png'],
        'favicon' => [64, 64, 'image/png'],
        'artwork' => [960, 1200, 'image/jpeg'],
    ];

    public const MAX_BYTES = 524288;

    public const MAX_BASE64 = 699052;

    public function canUpload(): bool
    {
        return app(RuntimeSettings::class)->read(BrandingSettings::class)->upload_enabled && $this->capable();
    }

    public function capable(): bool
    {
        return extension_loaded('gd')
            && function_exists('imagecreatefromstring')
            && function_exists('imagepng')
            && function_exists('imagejpeg');
    }

    /** @param array<string, string|null> $input
     * @return array<string, string|null>
     */
    public function prepare(array $input, ?bool $enabled = null): array
    {
        $result = [];
        foreach ($input as $kind => $image) {
            abort_unless(in_array($kind, ['logo', 'artwork'], true), 422);
            $result[$kind] = $image === null ? null : $this->normalize($kind, $image, $enabled);
        }

        return $result;
    }

    /** @param array<string, string|null> $images
     * @param  array<string, string|null>  $revisions
     * @return array<string, string|null>
     */
    public function updates(array $images, array $revisions): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        $updates = [];
        foreach ($images as $kind => $image) {
            if ($image === null && $revisions[$kind] === null) {
                continue;
            }
            $updates[$kind.'_image'] = $image;
            $revision = $image === null ? null : (string) Str::uuid();
            $updates[$kind.'_revision'] = $revision;
            if ($kind === 'logo') {
                $updates['favicon_revision'] = $revision;
                $updates['favicon_image'] = $image === null ? null : $this->favicon($image);
            }
        }

        return $updates;
    }

    /** @return array{bytes:string,mime:string} */
    public function image(string $kind, string $revision): array
    {
        abort_unless(isset(self::SPECS[$kind]) && Str::isUuid($revision), 404);
        $row = DB::table('portal_branding_media')->useWritePdo()
            ->where('kind', $kind)->where('revision', $revision)
            ->first(['image']);
        $encoded = $row?->image;
        abort_unless(is_string($encoded) && strlen($encoded) <= self::MAX_BASE64, 404);
        $bytes = base64_decode($encoded, true);
        abort_unless(is_string($bytes) && strlen($bytes) <= self::MAX_BYTES, 404);

        return ['bytes' => $bytes, 'mime' => self::SPECS[$kind][2]];
    }

    private function normalize(string $kind, string $encoded, ?bool $enabled = null): string
    {
        abort_unless(($enabled ?? $this->canUpload()) && $this->capable(), 403, 'Brand image uploads are unavailable.');
        [$width, $height, $mime] = self::SPECS[$kind];
        if (strlen($encoded) > self::MAX_BASE64) {
            $this->invalid($kind);
        }
        $bytes = base64_decode($encoded, true);
        if (! is_string($bytes) || strlen($bytes) > self::MAX_BYTES || base64_encode($bytes) !== $encoded) {
            $this->invalid($kind);
        }
        $header = @getimagesizefromstring($bytes);
        if ($header === false || $header[0] !== $width || $header[1] !== $height
            || ! in_array($header[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            $this->invalid($kind);
        }
        $source = @imagecreatefromstring($bytes);
        if ($source === false || imagesx($source) !== $width || imagesy($source) !== $height) {
            $this->invalid($kind);
        }
        $canvas = imagecreatetruecolor($width, $height);
        if ($canvas === false) {
            $this->invalid($kind);
        }
        if ($mime === 'image/png') {
            imagealphablending($canvas, false);
            imagesavealpha($canvas, true);
            $background = imagecolorallocatealpha($canvas, 0, 0, 0, 127);
        } else {
            $background = imagecolorallocate($canvas, 255, 255, 255);
        }
        if ($background === false) {
            $this->invalid($kind);
        }
        imagefill($canvas, 0, 0, $background);
        imagecopy($canvas, $source, 0, 0, 0, 0, $width, $height);
        ob_start();
        try {
            $written = $mime === 'image/png'
                ? imagepng($canvas, null, 6)
                : imagejpeg($canvas, null, 82);
            $normalized = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        if (! $written || ! is_string($normalized) || strlen($normalized) > self::MAX_BYTES) {
            $this->invalid($kind);
        }

        return base64_encode($normalized);
    }

    private function favicon(string $logo): string
    {
        $bytes = base64_decode($logo, true);
        $source = is_string($bytes) ? @imagecreatefromstring($bytes) : false;
        $canvas = imagecreatetruecolor(64, 64);
        if ($source === false || $canvas === false) {
            $this->invalid('logo');
        }
        imagealphablending($canvas, false);
        imagesavealpha($canvas, true);
        imagecopyresampled($canvas, $source, 0, 0, 0, 0, 64, 64, 256, 256);
        ob_start();
        try {
            $written = imagepng($canvas, null, 6);
            $result = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        if (! $written || ! is_string($result)) {
            $this->invalid('logo');
        }

        return base64_encode($result);
    }

    private function invalid(string $kind): never
    {
        throw ValidationException::withMessages(['brand_images.'.$kind => ['Use a valid cropped JPEG, PNG or WebP image within the size limit.']]);
    }
}

<?php

namespace App\Auth;

use Illuminate\Validation\ValidationException;

final class ProfileRaster
{
    public static function capable(): bool
    {
        return extension_loaded('gd')
            && function_exists('imagecreatefromstring')
            && function_exists('imagejpeg');
    }

    public static function normalize(string $encoded, int $width, int $height, int $maxBytes, int $maxBase64, string $field): string
    {
        $invalid = static function () use ($field, $width, $height): never {
            $kind = $field === 'cover.image' ? 'cover' : 'avatar';
            throw ValidationException::withMessages([$field => ["Use a valid {$width} × {$height} JPEG, PNG or WebP {$kind} image within the size limit."]]);
        };
        if (strlen($encoded) > $maxBase64) {
            $invalid();
        }

        $bytes = base64_decode($encoded, true);
        if (! is_string($bytes) || strlen($bytes) > $maxBytes || base64_encode($bytes) !== $encoded) {
            $invalid();
        }

        $header = @getimagesizefromstring($bytes);
        if ($header === false || $header[0] !== $width || $header[1] !== $height
            || ! in_array($header[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            $invalid();
        }

        $source = @imagecreatefromstring($bytes);
        if ($source === false || imagesx($source) !== $width || imagesy($source) !== $height) {
            $invalid();
        }

        $canvas = imagecreatetruecolor($width, $height);
        if ($canvas === false) {
            $invalid();
        }
        $white = imagecolorallocate($canvas, 255, 255, 255);
        if ($white === false) {
            $invalid();
        }
        imagefill($canvas, 0, 0, $white);
        imagecopy($canvas, $source, 0, 0, 0, 0, $width, $height);

        ob_start();
        try {
            $written = imagejpeg($canvas, null, 86);
            $normalized = ob_get_contents();
        } finally {
            ob_end_clean();
        }

        if (! $written || ! is_string($normalized) || strlen($normalized) > $maxBytes) {
            $invalid();
        }

        return base64_encode($normalized);
    }
}

<?php

namespace App\Services\Account;

use App\Support\RasterNormalizer;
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

        return RasterNormalizer::normalize($encoded, $width, $height, $maxBytes, $maxBase64, 'image/jpeg', 86, $invalid);
    }
}

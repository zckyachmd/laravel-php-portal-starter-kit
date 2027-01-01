<?php

namespace App\Support;

use Closure;

/** Bounded cropped raster normalization; policy and persistence belong to callers. */
final class RasterNormalizer
{
    /** @param Closure(): never $invalid */
    public static function normalize(string $encoded, int $width, int $height, int $maxBytes, int $maxBase64, string $mime, int $quality, Closure $invalid): string
    {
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
        if ($mime === 'image/png') {
            imagealphablending($canvas, false);
            imagesavealpha($canvas, true);
            $background = imagecolorallocatealpha($canvas, 0, 0, 0, 127);
        } else {
            $background = imagecolorallocate($canvas, 255, 255, 255);
        }
        if ($background === false) {
            $invalid();
        }
        imagefill($canvas, 0, 0, $background);
        imagecopy($canvas, $source, 0, 0, 0, 0, $width, $height);
        ob_start();
        try {
            $written = $mime === 'image/png'
                ? imagepng($canvas, null, $quality)
                : imagejpeg($canvas, null, $quality);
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

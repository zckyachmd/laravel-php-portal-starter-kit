<?php

use App\Services\Account\ProfileRaster;
use App\Services\Settings\ApplicationBranding;
use Illuminate\Validation\ValidationException;

function syntheticRasterCrop(int $width, int $height): string
{
    $image = imagecreatetruecolor($width, $height);
    imagealphablending($image, false);
    imagesavealpha($image, true);
    imagefill($image, 0, 0, imagecolorallocatealpha($image, 12, 60, 110, 127));
    imagefilledrectangle($image, 0, 0, (int) ($width / 2), $height - 1, imagecolorallocatealpha($image, 30, 100, 180, 0));
    ob_start();
    imagepng($image);

    return base64_encode((string) ob_get_clean());
}

it('retains each public raster format, dimensions, and alpha/background behavior', function (): void {
    $branding = new ApplicationBranding;
    if (! $branding->capable() || ! ProfileRaster::capable()) {
        $this->markTestSkipped('GD is required for synthetic raster characterization.');
    }
    $avatar = syntheticRasterCrop(256, 256);
    $cover = syntheticRasterCrop(1440, 240);
    $artwork = syntheticRasterCrop(960, 1200);
    $actual = [
        [ProfileRaster::normalize($avatar, 256, 256, 524288, 699052, 'avatar.image'), 256, 256, IMAGETYPE_JPEG],
        [ProfileRaster::normalize($cover, 1440, 240, 524288, 699052, 'cover.image'), 1440, 240, IMAGETYPE_JPEG],
        [$branding->prepare(['logo' => $avatar], true)['logo'], 256, 256, IMAGETYPE_PNG],
        [$branding->prepare(['artwork' => $artwork], true)['artwork'], 960, 1200, IMAGETYPE_JPEG],
    ];
    foreach ($actual as [$encoded, $width, $height, $type]) {
        expect($encoded)->toBeString();
        $bytes = base64_decode($encoded, true);
        expect($bytes)->toBeString()->and(strlen($bytes))->toBeLessThanOrEqual(524288);
        $header = getimagesizefromstring($bytes);
        expect(array_slice($header, 0, 3))->toBe([$width, $height, $type]);
        $image = imagecreatefromstring($bytes);
        $sample = imagecolorsforindex($image, imagecolorat($image, $width - 10, $height - 10));
        if ($type === IMAGETYPE_PNG) {
            expect($sample['alpha'])->toBe(127);
        } else {
            expect($sample['red'])->toBeGreaterThan(245)->and($sample['green'])->toBeGreaterThan(245)->and($sample['blue'])->toBeGreaterThan(245);
        }
    }
});

it('retains each public caller validation key and exact error wording', function (): void {
    if (! (new ApplicationBranding)->capable() || ! ProfileRaster::capable()) {
        $this->markTestSkipped('GD is required for synthetic raster characterization.');
    }
    $fixtures = [
        [fn () => ProfileRaster::normalize('invalid!', 256, 256, 524288, 699052, 'avatar.image'), 'avatar.image', 'Use a valid 256 × 256 JPEG, PNG or WebP avatar image within the size limit.'],
        [fn () => ProfileRaster::normalize(syntheticRasterCrop(64, 64), 1440, 240, 524288, 699052, 'cover.image'), 'cover.image', 'Use a valid 1440 × 240 JPEG, PNG or WebP cover image within the size limit.'],
        [fn () => (new ApplicationBranding)->prepare(['logo' => syntheticRasterCrop(64, 64)], true), 'brand_images.logo', 'Use a valid cropped JPEG, PNG or WebP image within the size limit.'],
        [fn () => (new ApplicationBranding)->prepare(['artwork' => 'invalid!'], true), 'brand_images.artwork', 'Use a valid cropped JPEG, PNG or WebP image within the size limit.'],
    ];
    foreach ($fixtures as [$normalize, $field, $message]) {
        try {
            $normalize();
            $this->fail('Invalid crop should be rejected.');
        } catch (ValidationException $exception) {
            expect($exception->errors())->toBe([$field => [$message]]);
        }
    }
});

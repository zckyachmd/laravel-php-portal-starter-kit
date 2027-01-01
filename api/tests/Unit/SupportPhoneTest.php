<?php

use App\Services\Settings\SupportPhone;

it('normalizes only human-formatted international numbers and rejects unsafe dial strings', function (): void {
    expect(SupportPhone::normalize('+1 (202) 555-0142'))->toBe('+12025550142');
    expect(SupportPhone::normalize('+628123456789'))->toBe('+628123456789');
    foreach (['', 'tel:+12025550142', '+12025550142;ext=9', '+0000000', '08123456789', '+123', '+1234567890123456', '+12025550142?subject=x', "+12025550142\n"] as $invalid) {
        expect(SupportPhone::normalize($invalid))->toBeNull();
    }
    expect(SupportPhone::canonical('+12025550142'))->toBeTrue();
    expect(SupportPhone::canonical('+1 (202) 555-0142'))->toBeFalse();
});

<?php

use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\ChatParticipantWindow;

it('requires exact nonsecret admission generations and rejects missing or malformed recorded values', function (): void {
    $original = new ChatAdmissionSnapshot(1, 2, 3, 0);
    expect($original->matches(ChatAdmissionSnapshot::fromRow((object) $original->columns())))->toBeTrue()
        ->and($original->matches(new ChatAdmissionSnapshot(2, 2, 3, 0)))->toBeFalse()
        ->and($original->matches(new ChatAdmissionSnapshot(1, 3, 3, 0)))->toBeFalse()
        ->and($original->matches(new ChatAdmissionSnapshot(1, 2, 4, 0)))->toBeFalse()
        ->and($original->matches(new ChatAdmissionSnapshot(1, 2, 3, 1)))->toBeFalse();
    expect(fn () => ChatAdmissionSnapshot::fromRow((object) ['admitted_access_revision' => 1]))->toThrow(ChatAdmissionDenied::class);
    expect(fn () => ChatAdmissionSnapshot::fromRow((object) [...$original->columns(), 'admitted_security_version' => false]))->toThrow(ChatAdmissionDenied::class);
    expect(fn () => new ChatAdmissionSnapshot(0, 1, 1, 0))->toThrow(ChatAdmissionDenied::class);
    expect(fn () => new ChatAdmissionSnapshot(1, 1, 1, -1))->toThrow(ChatAdmissionDenied::class);
});

it('allows only bounded nonregressed generations on explicit readmission', function (): void {
    $original = new ChatAdmissionSnapshot(3, 2, 4, 1);
    expect((new ChatAdmissionSnapshot(4, 2, 5, 1))->isMonotonicFrom($original))->toBeTrue()
        ->and($original->isMonotonicFrom($original))->toBeTrue()
        ->and((new ChatAdmissionSnapshot(4, 1, 5, 1))->isMonotonicFrom($original))->toBeFalse()
        ->and((new ChatAdmissionSnapshot(4, 2, 5, 0))->isMonotonicFrom($original))->toBeFalse();
    expect(fn () => new ChatAdmissionSnapshot(ChatParticipantWindow::MAX_SEQUENCE + 1, 1, 1, 0))->toThrow(ChatAdmissionDenied::class);
});

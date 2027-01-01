<?php

namespace App\Support\Chat\Admission;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Support\Chat\ChatParticipantWindow;
use stdClass;

/** Nonsecret durable generation metadata. Exact equality is required, not a lower bound. */
final readonly class ChatAdmissionSnapshot
{
    public const COLUMNS = [
        'admitted_access_revision', 'admitted_auth_policy_version',
        'admitted_chat_policy_version', 'admitted_security_version',
    ];

    public function __construct(
        public int $accessRevision,
        public int $authPolicyVersion,
        public int $chatPolicyVersion,
        public int $securityVersion,
    ) {
        foreach ([$accessRevision, $authPolicyVersion, $chatPolicyVersion] as $version) {
            self::counter($version, false);
        }
        self::counter($securityVersion, true);
    }

    public static function fromRow(stdClass $row): self
    {
        return new self(
            self::counter($row->admitted_access_revision ?? null, false),
            self::counter($row->admitted_auth_policy_version ?? null, false),
            self::counter($row->admitted_chat_policy_version ?? null, false),
            self::counter($row->admitted_security_version ?? null, true),
        );
    }

    /** @return array{admitted_access_revision:int,admitted_auth_policy_version:int,admitted_chat_policy_version:int,admitted_security_version:int} */
    public function columns(): array
    {
        return [
            'admitted_access_revision' => $this->accessRevision,
            'admitted_auth_policy_version' => $this->authPolicyVersion,
            'admitted_chat_policy_version' => $this->chatPolicyVersion,
            'admitted_security_version' => $this->securityVersion,
        ];
    }

    public function matches(self $other): bool
    {
        return $this->columns() === $other->columns();
    }

    public function isMonotonicFrom(self $previous): bool
    {
        return $this->accessRevision >= $previous->accessRevision
            && $this->authPolicyVersion >= $previous->authPolicyVersion
            && $this->chatPolicyVersion >= $previous->chatPolicyVersion
            && $this->securityVersion >= $previous->securityVersion;
    }

    public static function counter(mixed $value, bool $zeroAllowed): int
    {
        if (! is_int($value) && (! is_string($value) || preg_match('/\A(?:0|[1-9][0-9]{0,15})\z/D', $value) !== 1)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
        $counter = (int) $value;
        if ($counter < ($zeroAllowed ? 0 : 1) || $counter > ChatParticipantWindow::MAX_SEQUENCE) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }

        return $counter;
    }
}

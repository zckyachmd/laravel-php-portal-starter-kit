<?php

namespace App\Support\Chat\Crypto;

/** Maps to encrypted_body/body_key_version or encrypted_name/name_key_version. */
final readonly class ChatEncryptedValue
{
    public function __construct(public string $ciphertext, public string $keyVersion) {}
}

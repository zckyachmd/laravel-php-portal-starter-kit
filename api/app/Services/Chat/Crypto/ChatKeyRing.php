<?php

namespace App\Services\Chat\Crypto;

use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use Illuminate\Encryption\Encrypter;
use Illuminate\Support\Str;
use SensitiveParameter;
use Throwable;

/**
 * Inert crypto boundary. Only a future authorized service may supply trusted row identity
 * and obtain a ring from a protected secret source. No APP_KEY, database or config binding.
 */
final class ChatKeyRing
{
    private const CIPHER = 'aes-256-gcm';

    private const MAX_ENVELOPE_BYTES = 100000;

    private const MAX_KEYS = 64;

    /** @var array<string, Encrypter> */
    private array $keys = [];

    private readonly string $namespace;

    private function __construct(private readonly string $activeKeyVersion, string $namespace)
    {
        $this->namespace = strtolower($namespace);
    }

    /** @param array<array-key, mixed> $encodedKeys Exact stable IDs mapped to canonical base64 32-byte keys. */
    public static function fromSecretSource(string $namespace, string $activeKeyVersion, #[SensitiveParameter] array $encodedKeys): self
    {
        if (! Str::isUuid($namespace) || ! self::validKeyVersion($activeKeyVersion)
            || count($encodedKeys) < 1 || count($encodedKeys) > self::MAX_KEYS
            || ! isset($encodedKeys[$activeKeyVersion])) {
            throw new ChatCryptoUnavailable;
        }

        $ring = new self($activeKeyVersion, $namespace);
        $seen = [];
        try {
            foreach ($encodedKeys as $version => $encoded) {
                if (! is_string($version) || ! self::validKeyVersion($version) || ! is_string($encoded)
                    || strlen($encoded) !== 44) {
                    throw new ChatCryptoUnavailable;
                }
                $key = base64_decode($encoded, true);
                if ($key === false || ! Encrypter::supported($key, self::CIPHER)
                    || base64_encode($key) !== $encoded || in_array($key, $seen, true)) {
                    throw new ChatCryptoUnavailable;
                }
                $seen[] = $key;
                $ring->keys[$version] = new Encrypter($key, self::CIPHER);
            }
        } catch (Throwable) {
            throw new ChatCryptoUnavailable;
        }

        return $ring;
    }

    public function encrypt(ChatCipherContext $context, #[SensitiveParameter] string $plaintext): ChatEncryptedValue
    {
        if (! self::validText($context, $plaintext)) {
            throw new ChatCryptoUnavailable;
        }
        try {
            // Native Laravel AEAD does not expose associated data. Authenticate the canonical
            // context and key version inside the encrypted plaintext, and compare before release.
            $envelope = json_encode([
                'binding' => $this->binding($context, $this->activeKeyVersion),
                'body' => base64_encode($plaintext),
            ], JSON_THROW_ON_ERROR);
            $ciphertext = $this->keys[$this->activeKeyVersion]->encryptString($envelope);
            if (strlen($ciphertext) > self::MAX_ENVELOPE_BYTES) {
                throw new ChatCryptoUnavailable;
            }

            return new ChatEncryptedValue($ciphertext, $this->activeKeyVersion);
        } catch (Throwable) {
            throw new ChatCryptoUnavailable;
        }
    }

    public function decrypt(ChatCipherContext $context, #[SensitiveParameter] ChatEncryptedValue $value): string
    {
        if (! self::validKeyVersion($value->keyVersion) || ! isset($this->keys[$value->keyVersion])
            || strlen($value->ciphertext) > self::MAX_ENVELOPE_BYTES || $value->ciphertext === '') {
            throw new ChatCryptoUnavailable;
        }
        try {
            $decoded = json_decode($this->keys[$value->keyVersion]->decryptString($value->ciphertext), true, 8, JSON_THROW_ON_ERROR);
            if (! is_array($decoded) || array_keys($decoded) !== ['binding', 'body']
                || $decoded['binding'] !== $this->binding($context, $value->keyVersion)
                || ! is_string($decoded['body'])) {
                throw new ChatCryptoUnavailable;
            }
            $plaintext = base64_decode($decoded['body'], true);
            if ($plaintext === false || base64_encode($plaintext) !== $decoded['body']
                || ! self::validText($context, $plaintext)) {
                throw new ChatCryptoUnavailable;
            }

            return $plaintext;
        } catch (Throwable) {
            // Do not chain library errors or return unauthenticated plaintext.
            throw new ChatCryptoUnavailable;
        }
    }

    /**
     * Scope-bound equality indexes across retained keys; never expose raw key material.
     *
     * @return array<string,string>
     */
    public function spaceNameIndexes(TeamsMode $mode, ?string $teamId, #[SensitiveParameter] string $normalizedName): array
    {
        if (($mode === TeamsMode::TeamWorkspace) !== ($teamId !== null)
            || ($teamId !== null && ! Str::isUuid($teamId)) || $normalizedName === '' || strlen($normalizedName) > 512 || ! mb_check_encoding($normalizedName, 'UTF-8')) {
            throw new ChatCryptoUnavailable;
        }
        try {
            $binding = json_encode(['namespace' => $this->namespace, 'mode' => $mode->value, 'team' => $teamId === null ? null : strtolower($teamId), 'purpose' => 'space.channel.name.index.v1', 'name' => $normalizedName], JSON_THROW_ON_ERROR);
            $indexes = [];
            foreach ($this->keys as $version => $encrypter) {
                $key = hash_hkdf('sha256', $encrypter->getKey(), 32, 'portal.chat.channel-name-index.v1', $this->namespace);
                $indexes[$version] = hash_hmac('sha256', $binding, $key);
            }

            return $indexes;
        } catch (Throwable) {
            throw new ChatCryptoUnavailable;
        }
    }

    public function activeKeyVersion(): string
    {
        return $this->activeKeyVersion;
    }

    /** @return array<string, string|int|null> */
    private function binding(ChatCipherContext $context, string $keyVersion): array
    {
        return [
            'format' => 1,
            'namespace' => $this->namespace,
            'key_version' => $keyVersion,
            ...$context->binding(),
        ];
    }

    private static function validKeyVersion(string $value): bool
    {
        return preg_match('/\A[a-z][a-z0-9_-]{0,63}\z/D', $value) === 1;
    }

    private static function validText(ChatCipherContext $context, #[SensitiveParameter] string $text): bool
    {
        return $text !== '' && strlen($text) <= $context->maxBytes && mb_check_encoding($text, 'UTF-8');
    }

    /** @return array{active_key_version: string} */
    public function __debugInfo(): array
    {
        return ['active_key_version' => $this->activeKeyVersion];
    }

    /** @return never */
    public function __serialize(): array
    {
        throw new ChatCryptoUnavailable;
    }

    /** @param array<mixed> $data */
    public function __unserialize(#[SensitiveParameter] array $data): void
    {
        throw new ChatCryptoUnavailable;
    }
}

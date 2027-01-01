<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use Illuminate\Support\Facades\DB;
use Normalizer;
use SensitiveParameter;

final class ChatSpaceName
{
    public function __construct(private readonly ChatKeySource $keys) {}

    /**
     * Requires the access mutation lock; one scope-local name across all retained index key versions.
     *
     * @return array{encrypted_name:string,name_key_version:string,channel_name_index:?string}
     */
    public function encryptedLocked(ChatScope $scope, ChatSpaceKind $kind, string $spaceId, #[SensitiveParameter] string $name): array
    {
        if (DB::transactionLevel() < 1 || strlen($name) > 512 || ! mb_check_encoding($name, 'UTF-8')) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
        $display = Normalizer::normalize(trim($name), Normalizer::FORM_C);
        if ($display === false || $display === '' || mb_strlen($display) > 80 || preg_match('/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u', $display) !== 0) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
        $ring = $this->keys->ring();
        if ($ring === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
        $index = null;
        if ($kind === ChatSpaceKind::Channel) {
            $normalized = Normalizer::normalize(mb_convert_case($display, MB_CASE_FOLD, 'UTF-8'), Normalizer::FORM_C);
            if ($normalized === false) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
            }
            if ($normalized === mb_convert_case(DefaultTeamChannel::NAME, MB_CASE_FOLD, 'UTF-8') && DefaultTeamChannel::find($scope, $spaceId) === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
            }
            $indexes = $ring->spaceNameIndexes($scope->mode, $scope->teamId, $normalized);
            $query = DB::table('chat_spaces')->useWritePdo()->where('kind', $kind->value)->where('id', '<>', $spaceId);
            if ($scope->mode === TeamsMode::TeamWorkspace) {
                $query->where('team_id', $scope->teamId);
            }
            // Retain prior keys or re-index all names before removal; absent old key fails closed.
            if ((clone $query)->whereNotIn('name_key_version', array_keys($indexes))->exists() || (clone $query)->whereIn('channel_name_index', array_values($indexes))->exists()) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
            }
            $index = $indexes[$ring->activeKeyVersion()];
        }
        $nameValue = $ring->encrypt(ChatCipherContext::spaceName($scope->mode, $scope->teamId, $spaceId, $kind), $display);

        return ['encrypted_name' => $nameValue->ciphertext, 'name_key_version' => $nameValue->keyVersion, 'channel_name_index' => $index];
    }

    public function displayLocked(ChatScope $scope, ChatSpaceKind $kind, string $spaceId, string $ciphertext, string $keyVersion): string
    {
        $ring = $this->keys->ring();
        if (DB::transactionLevel() < 1 || $ring === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }

        return $ring->decrypt(ChatCipherContext::spaceName($scope->mode, $scope->teamId, $spaceId, $kind), new ChatEncryptedValue($ciphertext, $keyVersion));
    }
}

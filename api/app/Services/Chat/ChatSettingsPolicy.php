<?php

namespace App\Services\Chat;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Access\AppAdminInvariant;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Settings\ChatSpacesSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ChatSettingsPolicy
{
    public const LIMITS = [
        'message_max_characters' => [256, 8000],
        'account_messages_per_minute' => [5, 60],
        'conversation_messages_per_minute' => [3, 30],
        'edit_window_minutes' => [0, 60],
        'retention_days' => [7, 365],
    ];

    public const SPACE_LIMITS = [
        'channel_max_participants' => [2, 200],
        'team_max_channels' => [1, 100],
        'max_private_groups' => [1, 50],
        'invitation_expiry_days' => [1, 30],
    ];

    public const SPACE_FLAGS = ['team_channels_enabled', 'private_groups_enabled', 'space_message_notifications'];

    public const FLAGS = ['author_delete_enabled', 'markdown_enabled', 'links_enabled', 'push_allowed'];

    public function __construct(private readonly RuntimeSettings $runtime, private readonly AddonPolicy $activation, private readonly AddonPermissions $permissions, private readonly AdmissionAccess $admission) {}

    /** @return array<string,mixed> */
    public function current(Request $request): array
    {
        $actor = $this->actor($request, false);
        $descriptor = $this->activation->descriptor($actor, AddonKey::Chat);
        abort_unless($descriptor !== null && is_int($descriptor['policy_version']), 503);
        $policy = $this->runtime->read(ChatSettings::class);
        abort_unless($this->runtime->revision('chat')['version'] === $descriptor['policy_version'], 409);

        return ['descriptor' => $descriptor, 'policy' => $this->fields($policy), 'spaces_policy' => $this->spaceFields(), 'can_manage' => $this->eligible($actor, true)];
    }

    /** @param array<string,mixed> $values */
    public function review(Request $request, int $version, array $values, ?array $spaces = null): string
    {
        $actor = $this->actor($request, true);
        $this->validate($values, $spaces);
        abort_unless($this->runtime->revision('chat')['version'] === $version, 409);
        abort_if($this->fields($this->runtime->read(ChatSettings::class)) === $values && ($spaces === null || $this->spaceFields() === $spaces), 409, 'No Chat policy changes.');
        $token = Str::random(64);
        $request->session()->forget('auth.password_confirmed_at');
        $request->session()->put('portal.chat_settings_review', ['hash' => hash('sha256', $token), 'actor' => (string) $actor->getKey(), 'version' => $version, 'values' => $values, 'spaces' => $spaces, 'at' => now()->timestamp]);

        return $token;
    }

    /** @param array<string,mixed> $values
     * @return array<string,mixed>
     */
    public function commit(Request $request, int $version, array $values, string $token, ?array $spaces = null): array
    {
        $this->validate($values, $spaces);
        DB::transaction(function () use ($request, $version, $values, $token, $spaces): void {
            AccessMutationLock::acquire();
            $actor = $this->actor($request, true, true);
            $review = $request->session()->get('portal.chat_settings_review');
            $now = now()->timestamp;
            abort_unless(is_array($review) && is_string($review['hash'] ?? null) && hash_equals($review['hash'], hash('sha256', $token))
                && ($review['actor'] ?? null) === (string) $actor->getKey() && ($review['version'] ?? null) === $version
                && ($review['values'] ?? null) === $values && ($review['spaces'] ?? null) === $spaces && is_int($review['at'] ?? null)
                && $review['at'] <= $now && $now - $review['at'] < 300, 409, 'Review the settings again.');
            $this->admission->freshProof($request);
            abort_unless((int) $request->session()->get('auth.password_confirmed_at') >= $review['at'], 423);
            abort_unless($this->runtime->revision('chat', true)['version'] === $version, 409);
            $settings = $this->runtime->read(ChatSettings::class);
            $before = $this->fields($settings);
            $beforeSpaces = $spaces === null ? null : $this->spaceFields();
            abort_if($before === $values && ($spaces === null || $beforeSpaces === $spaces), 409);
            if ($spaces !== null) {
                abort_unless($beforeSpaces !== null, 422);
            }
            $next = $this->runtime->advance('chat', $version);
            $chatSpaceValues = array_intersect_key($spaces ?? [], array_flip(['team_channels_enabled', 'channel_max_participants', 'team_max_channels']));
            if ($spaces !== null) {
                $chatSpaceValues['notification_category'] = $spaces['space_message_notifications'] ? 'all_messages' : 'dm_mentions';
            }
            $this->runtime->save($settings, $values + $chatSpaceValues);
            if ($spaces !== null) {
                $this->runtime->save($this->runtime->read(ChatSpacesSettings::class), array_intersect_key($spaces, array_flip(['private_groups_enabled', 'max_private_groups', 'invitation_expiry_days'])));
            }
            $this->runtime->audit($actor, 'chat', $next, $before + ($beforeSpaces ?? []), $values + ($spaces ?? []));
            // The shared Chat revision seals all previous admission snapshots, never restores history.
        });
        $request->session()->forget(['portal.chat_settings_review', 'auth.password_confirmed_at']);

        return $this->current($request);
    }

    /** @return array<string,mixed> */
    private function fields(ChatSettings $settings): array
    {
        $values = [];
        foreach ([...array_keys(self::LIMITS), ...self::FLAGS] as $key) {
            $values[$key] = $settings->$key;
        }

        return $values;
    }

    /** @param array<string,mixed> $values */
    private function validate(array $values, ?array $spaces): void
    {
        abort_unless(count($values) === count(self::LIMITS) + count(self::FLAGS), 422);
        foreach (self::LIMITS as $key => [$min, $max]) {
            abort_unless(is_int($values[$key] ?? null) && $values[$key] >= $min && $values[$key] <= $max, 422);
        }
        foreach (self::FLAGS as $key) {
            abort_unless(is_bool($values[$key] ?? null), 422);
        }
        abort_if($values['conversation_messages_per_minute'] > $values['account_messages_per_minute'], 422);
        if ($spaces !== null) {
            abort_unless($this->spaceFields() !== null && count($spaces) === count(self::SPACE_LIMITS) + count(self::SPACE_FLAGS), 422);
            foreach (self::SPACE_LIMITS as $key => [$min, $max]) {
                abort_unless(is_int($spaces[$key] ?? null) && $spaces[$key] >= $min && $spaces[$key] <= $max, 422);
            }
            foreach (self::SPACE_FLAGS as $key) {
                abort_unless(is_bool($spaces[$key] ?? null), 422);
            }
            abort_if($spaces['space_message_notifications'] && app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace, 422);
        }
    }

    /** @return array<string,int|bool>|null */
    private function spaceFields(): ?array
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return null;
        }
        $chat = $this->runtime->read(ChatSettings::class);
        $spaces = $this->runtime->read(ChatSpacesSettings::class);

        return [
            'channel_max_participants' => $chat->channel_max_participants,
            'team_max_channels' => $chat->team_max_channels,
            'max_private_groups' => $spaces->max_private_groups,
            'invitation_expiry_days' => $spaces->invitation_expiry_days,
            'team_channels_enabled' => $chat->team_channels_enabled,
            'private_groups_enabled' => $spaces->private_groups_enabled,
            'space_message_notifications' => $chat->notification_category === 'all_messages',
        ];
    }

    private function actor(Request $request, bool $manage, bool $lock = false): User
    {
        abort_unless($this->permissions->registered(AddonKey::Chat), 404);
        $actor = $this->admission->actor($request, manager: true, lock: $lock);
        abort_unless($this->eligible($actor, $manage), 403);

        return $actor;
    }

    private function eligible(User $actor, bool $manage): bool
    {
        return AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, 'settings.chat.view', ...($manage ? ['settings.chat.manage'] : [])])->where('users.id', $actor->getKey())->exists();
    }
}

<?php

namespace App\Services\Chat;

use App\Enums\Installation\TeamsMode;
use App\Support\Chat\ChatScope;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Metadata only; caller must establish own current admission under the shared access lock. */
final class ChatRecentState
{
    public const UNREAD_CAP = 100;

    /** A correlated history scope for the exact aliases own and room. Never retrieves ciphertext. */
    public static function visible(ChatScope $scope, bool $space, string $room = 'room'): Builder
    {
        $foreign = $space ? 'space_id' : 'conversation_id';
        $participants = $space ? 'chat_space_participants' : 'chat_conversation_participants';
        $messages = $space ? 'chat_space_messages' : 'chat_conversation_messages';
        $query = DB::table($messages.' as recent_message')->useWritePdo()
            ->join($participants.' as recent_author', fn ($join) => $join
                ->on('recent_author.id', '=', 'recent_message.author_participant_id')
                ->on('recent_author.'.$foreign, '=', 'recent_message.'.$foreign))
            ->whereColumn('recent_message.'.$foreign, 'own.'.$foreign)
            ->whereColumn('recent_message.sequence', '>', 'own.joined_after_sequence')
            ->whereColumn('recent_message.sequence', '<=', $room.'.last_sequence')
            ->whereColumn('recent_message.author_epoch', '<=', 'recent_author.epoch')
            ->where('recent_message.expires_at', '>', now())
            ->where('recent_message.state', 'active')
            ->whereNotNull('recent_message.encrypted_body')->whereNotNull('recent_message.body_key_version')
            ->whereNull('recent_message.deleted_at');
        if ($space) {
            $query->where('recent_author.team_id', $scope->teamId);
        } elseif ($scope->mode === TeamsMode::TeamWorkspace) {
            $query->where('recent_author.team_id', $scope->teamId)->where(fn ($author) => $author
                ->whereColumn('recent_author.membership_id', $room.'.direct_first_membership_id')
                ->orWhereColumn('recent_author.membership_id', $room.'.direct_second_membership_id'));
        } else {
            $query->where(fn ($author) => $author
                ->whereColumn('recent_author.user_id', $room.'.direct_first_user_id')
                ->orWhereColumn('recent_author.user_id', $room.'.direct_second_user_id'));
        }

        return $query;
    }

    /** Indexed per-room lookup; apply to authorized directory query before pagination. */
    public static function latest(ChatScope $scope, bool $space, string $room = 'room'): Builder
    {
        return self::visible($scope, $space, $room)->select('recent_message.created_at')->orderByDesc('recent_message.sequence')->limit(1);
    }

    /** Bounded 100 incoming active rows per window; 100 means 99+ in the UI. */
    private static function unreadRows(ChatScope $scope, bool $space, string $room): Builder
    {
        return self::visible($scope, $space, $room)->whereColumn('recent_message.sequence', '>', 'own.last_read_sequence')
            ->whereColumn('recent_message.author_participant_id', '<>', 'own.id');
    }

    private static function unread(ChatScope $scope, bool $space, string $room = 'room'): Builder
    {
        $bounded = self::unreadRows($scope, $space, $room)
            ->select('recent_message.sequence')->orderByDesc('recent_message.sequence')->limit(self::UNREAD_CAP);

        return DB::query()->fromSub($bounded, 'unread_window')->selectRaw('COUNT(*)');
    }

    /**
     * The caller supplies the exact currently admitted own-room query. Limit
     * only AFTER requiring at least one genuine unread message: 100 returned
     * rows necessarily mean 100+ unread, regardless of directory size.
     */
    public static function alerts(Builder $admitted, ChatScope $scope, bool $space, string $room, string $kind, string $authority): array
    {
        $unread = self::unreadRows($scope, $space, $room);
        $rows = $admitted->whereExists((clone $unread)->selectRaw('1'))
            ->select([$room.'.id as room_id', 'own.epoch'])
            ->selectSub((clone $unread)->select('recent_message.created_at')->orderByDesc('recent_message.sequence')->limit(1), 'incoming_at')
            ->selectSub((clone $unread)->select('recent_message.sequence')->orderByDesc('recent_message.sequence')->limit(1), 'incoming_sequence')
            ->selectSub(self::unread($scope, $space, $room), 'unread_count')
            ->orderByDesc('incoming_at')->orderBy($room.'.id')->limit(self::UNREAD_CAP)->get();

        return $rows->map(static fn ($row): array => [
            'scope' => $scope->teamId ?? 'app',
            'kind' => $kind,
            'id' => (string) $row->room_id,
            'authority' => $authority,
            'epoch' => (int) $row->epoch,
            'unread' => (int) $row->unread_count,
            'incoming_sequence' => (int) $row->incoming_sequence,
            'incoming_at' => Carbon::parse($row->incoming_at)->utc()->toISOString(),
        ])->all();
    }

    /** Returned entries already passed the exact admission checks; one SQL query for the whole returned directory batch. */
    public static function attach(ChatScope $scope, bool $space, array $entries): array
    {
        $ids = [];
        foreach ($entries as $entry) {
            $id = $space
                ? (($entry['membership_state'] ?? null) === 'joined' ? $entry['participant']['id'] : null)
                : (($entry['requires_readmission'] ?? true) ? null : $entry['participant_id']);
            if ($id !== null) {
                $ids[] = $id;
            }
        }
        if ($ids === []) {
            return $entries;
        }
        $foreign = $space ? 'space_id' : 'conversation_id';
        $participants = $space ? 'chat_space_participants' : 'chat_conversation_participants';
        $rooms = $space ? 'chat_spaces' : 'chat_conversations';
        $query = DB::table($participants.' as own')->useWritePdo()
            ->join($rooms.' as room', 'room.id', '=', 'own.'.$foreign)
            ->whereIn('own.id', array_unique($ids))->whereNull('own.left_at')->whereNull('room.archived_at');
        if ($scope->mode === TeamsMode::TeamWorkspace) {
            $query->where('own.team_id', $scope->teamId)->where('room.team_id', $scope->teamId);
        }
        $rows = $query->select(['own.id', 'own.last_read_sequence'])
            ->selectSub(self::latest($scope, $space), 'latest_at')
            ->selectSub(self::unread($scope, $space), 'unread_count')->get()->keyBy('id');

        return array_map(static function (array $entry) use ($space, $rows): array {
            $id = $space ? ($entry['participant']['id'] ?? null) : $entry['participant_id'];
            $row = $id === null ? null : $rows->get($id);
            if (! $row instanceof stdClass) {
                return $entry;
            }
            $entry['recent'] = [
                'last_message_at' => $row->latest_at === null ? null : Carbon::parse($row->latest_at)->utc()->toIso8601String(),
                'unread_count' => (int) $row->unread_count,
                'read_sequence' => (int) $row->last_read_sequence,
            ];

            return $entry;
        }, $entries);
    }
}

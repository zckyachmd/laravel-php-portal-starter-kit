<?php

namespace App\Services\Chat;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** One account budget across direct and space messages and all of its teams, under AccessMutationLock. */
final class ChatAccountMessageBudget
{
    public function requireAvailableLocked(ChatParticipantIdentity $actor, int $limit, Carbon $since): void
    {
        if (DB::transactionLevel() < 1 || $limit < 5 || $limit > 60) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
        $direct = DB::table('chat_conversation_messages as message')->useWritePdo()
            ->join('chat_conversation_participants as author', function (JoinClause $join): void {
                $join->on('author.id', '=', 'message.author_participant_id')->on('author.conversation_id', '=', 'message.conversation_id');
            })->where('message.created_at', '>=', $since);
        if ($actor->scope->mode === TeamsMode::TeamWorkspace) {
            $accountId = DB::table('team_memberships')->useWritePdo()->where('id', $actor->id)->where('team_id', $actor->scope->teamId)->where('active', true)->value('user_id');
            if ($accountId === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $direct->join('team_memberships as membership', function (JoinClause $join): void {
                $join->on('membership.id', '=', 'author.membership_id')->on('membership.team_id', '=', 'author.team_id');
            })->where('membership.user_id', $accountId);
        } else {
            $accountId = $actor->id;
            $direct->where('author.user_id', $accountId);
        }
        $remaining = $limit - DB::query()->useWritePdo()->fromSub($direct->select('message.id')->limit($limit), 'bounded_direct')->count();
        if ($remaining < 1) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::RateLimited);
        }
        if ($actor->scope->mode === TeamsMode::TeamWorkspace) {
            $spaces = DB::table('chat_space_messages as message')->useWritePdo()
                ->join('chat_space_participants as author', function (JoinClause $join): void {
                    $join->on('author.id', '=', 'message.author_participant_id')->on('author.space_id', '=', 'message.space_id');
                })->join('team_memberships as membership', function (JoinClause $join): void {
                    $join->on('membership.id', '=', 'author.membership_id')->on('membership.team_id', '=', 'author.team_id');
                })->where('membership.user_id', $accountId)->where('message.created_at', '>=', $since);
            if ($spaces->offset($remaining - 1)->limit(1)->exists()) {
                throw new ChatMessageWriteDenied(ChatMessageWriteDenial::RateLimited);
            }
        }
    }
}

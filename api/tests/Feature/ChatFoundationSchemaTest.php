<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Chat\ChatPermissionCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

/** Synthetic valid generation metadata, not an admission proof. */
function chatFoundationGenerationFixture(): array
{
    return ['admitted_access_revision' => 1, 'admitted_auth_policy_version' => 1, 'admitted_chat_policy_version' => 1, 'admitted_security_version' => 0];
}

it('installs only inert chat settings and mode-specific empty core tables', function (): void {
    $mode = app(InstallationProfile::class)->verify();
    $settings = app(RuntimeSettings::class)->read(ChatSettings::class);
    expect($settings->enabled)->toBeFalse()
        ->and($settings->oversight_enabled)->toBeFalse()
        ->and($settings->push_allowed)->toBeFalse()
        ->and($settings->email_allowed)->toBeFalse()
        ->and($settings->team_channels_enabled)->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(app(RuntimeSettings::class)->revision('chat')['version'])->toBe(1);

    foreach (['chat_conversations', 'chat_conversation_participants', 'chat_conversation_messages', 'chat_conversation_message_operations', 'chat_conversation_notice_sources'] as $table) {
        expect(Schema::hasTable($table))->toBeTrue();
        expect(DB::table($table)->count())->toBe(0);
    }
    expect(Schema::hasColumn('chat_conversations', 'team_id'))->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(Schema::hasColumn('chat_conversations', 'encrypted_name'))->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(Schema::hasColumn('chat_conversation_participants', 'membership_id'))->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(Schema::hasColumn('chat_conversation_participants', 'user_id'))->toBe($mode === TeamsMode::SingleWorkspace)
        ->and(Schema::hasColumn('chat_conversation_messages', 'encrypted_body'))->toBeTrue()
        ->and(Schema::hasColumn('chat_conversation_messages', 'body'))->toBeFalse()
        ->and(Schema::hasTable('chat_mentions'))->toBeFalse()
        ->and(Schema::hasTable('chat_conversation_mentions'))->toBeFalse()
        ->and(Schema::hasTable('chat_oversight_grants'))->toBeFalse()
        ->and(Schema::hasTable('chat_delivery_intents'))->toBeFalse();
    $reserved = array_keys(ChatPermissionCatalog::global($mode));
    expect(array_intersect($reserved, array_keys(PermissionCatalog::availableGlobal())))->toBe([])
        ->and(DB::table('permissions')->whereIn('name', $reserved)->exists())->toBeFalse();
    $chatRoutes = collect(Route::getRoutes()->getRoutes())->filter(fn ($route) => str_contains($route->uri(), '/chat/direct-'));
    $prefix = $mode === TeamsMode::TeamWorkspace ? 'api.v1.workspace.chat.' : 'api.v1.chat.';
    $expected = collect(['direct.index', 'direct.recipients', 'direct.readmit', 'direct.create', 'typing.show', 'typing.update', 'messages.read', 'messages.index', 'messages.store', 'messages.update', 'messages.destroy'])
        ->map(fn (string $name): string => $prefix.$name)->sort()->values()->all();
    expect($chatRoutes->map(fn ($route) => $route->getName())->sort()->values()->all())->toBe($expected)
        ->and($chatRoutes->every(fn ($route): bool => str_contains($route->uri(), '/workspace/') === ($mode === TeamsMode::TeamWorkspace)))->toBeTrue();
    expect(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse();
});

it('fails closed on unregistered activation and unimplemented delivery flags even after a raw fixture mutation', function (): void {
    setRuntimeFixture('chat', ['enabled' => true]);
    expect(fn () => app(AddonPolicy::class)->requireEnabled(AddonKey::Chat))->toThrow(HttpException::class);
    setRuntimeFixture('chat', ['enabled' => false]);
    foreach (['oversight_enabled', 'email_allowed'] as $flag) {
        setRuntimeFixture('chat', [$flag => true]);
        expect(fn () => app(RuntimeSettings::class)->read(ChatSettings::class))
            ->toThrow(HttpException::class, 'Chat settings are unavailable.');
        setRuntimeFixture('chat', [$flag => false]);
    }
});

it('rejects a cross-team participant with schema foreign keys in team mode', function (): void {
    if (app(InstallationProfile::class)->verify() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team scope does not exist in single workspace.');
    }

    $first = Team::create(['name' => 'Synthetic one', 'description' => 'Synthetic chat fixture']);
    $second = Team::create(['name' => 'Synthetic two', 'description' => 'Synthetic chat fixture']);
    $member = TeamMembership::create([
        'team_id' => $first->id, 'user_id' => User::factory()->create()->id,
        'active' => true, 'team_admin' => false,
    ]);
    $other = TeamMembership::create([
        'team_id' => $second->id, 'user_id' => User::factory()->create()->id,
        'active' => true, 'team_admin' => false,
    ]);
    $conversation = (string) Str::uuid7();
    DB::table('chat_conversations')->insert([
        'id' => $conversation, 'kind' => 'channel', 'team_id' => $first->id,
        'created_by_membership_id' => $member->id, 'encrypted_name' => 'synthetic-ciphertext',
        'name_key_version' => 'fixture', 'channel_name_index' => str_repeat('a', 64),
        'created_at' => now(), 'updated_at' => now(),
    ]);
    expect(fn () => DB::transaction(fn () => DB::table('chat_conversation_participants')->insert([
        ...chatFoundationGenerationFixture(), 'id' => (string) Str::uuid7(), 'conversation_id' => $conversation,
        'team_id' => $first->id, 'membership_id' => $other->id, 'joined_at' => now(),
        'created_at' => now(), 'updated_at' => now(),
    ])))->toThrow(QueryException::class);
    expect(DB::table('chat_conversation_participants')->count())->toBe(0);
    $pair = [(string) $member->id, (string) $other->id];
    sort($pair, SORT_STRING);
    expect(fn () => DB::transaction(fn () => DB::table('chat_conversations')->insert([
        'id' => (string) Str::uuid7(), 'kind' => 'direct', 'team_id' => $first->id,
        'created_by_membership_id' => $member->id, 'direct_first_membership_id' => $pair[0], 'direct_second_membership_id' => $pair[1],
        'created_at' => now(), 'updated_at' => now(),
    ])))->toThrow(QueryException::class);
    $localParticipant = (string) Str::uuid7();
    $remoteParticipant = (string) Str::uuid7();
    $remoteConversation = (string) Str::uuid7();
    DB::table('chat_conversations')->insert([
        'id' => $remoteConversation, 'kind' => 'channel', 'team_id' => $second->id,
        'created_by_membership_id' => $other->id, 'encrypted_name' => 'synthetic-ciphertext', 'name_key_version' => 'fixture',
        'channel_name_index' => str_repeat('a', 64), 'created_at' => now(), 'updated_at' => now(),
    ]);
    DB::table('chat_conversation_participants')->insert([
        [...chatFoundationGenerationFixture(), 'id' => $localParticipant, 'conversation_id' => $conversation, 'team_id' => $first->id, 'membership_id' => $member->id, 'joined_at' => now()],
        [...chatFoundationGenerationFixture(), 'id' => $remoteParticipant, 'conversation_id' => $remoteConversation, 'team_id' => $second->id, 'membership_id' => $other->id, 'joined_at' => now()],
    ]);
    $message = ['id' => (string) Str::uuid7(), 'conversation_id' => $conversation, 'author_participant_id' => $remoteParticipant,
        'author_epoch' => 1, 'client_operation_id' => (string) Str::uuid7(), 'sequence' => 1, 'state' => 'active',
        'encrypted_body' => 'synthetic-ciphertext', 'body_key_version' => 'fixture', 'created_at' => now(), 'expires_at' => now()->addDays(7)];
    expect(fn () => DB::transaction(fn () => DB::table('chat_conversation_messages')->insert($message)))->toThrow(QueryException::class);
    DB::table('chat_conversation_messages')->insert([...$message, 'author_participant_id' => $localParticipant]);
    expect(fn () => DB::transaction(fn () => DB::table('team_memberships')->where('id', $member->id)->delete()))->toThrow(QueryException::class);
});

it('enforces conversation shape, canonical pair and participant/message row bounds', function (): void {
    $teams = app(InstallationProfile::class)->verify() === TeamsMode::TeamWorkspace;
    $first = User::factory()->create();
    $second = User::factory()->create();
    $scope = [];
    if ($teams) {
        $team = Team::create(['name' => 'Synthetic chat constraints']);
        $members = collect([$first, $second])->map(fn (User $user) => TeamMembership::create([
            'team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false,
        ]));
        $scope = ['team_id' => $team->id];
        $ids = $members->pluck('id')->all();
        $suffix = 'membership_id';
    } else {
        $ids = [(string) $first->id, (string) $second->id];
        $suffix = 'user_id';
    }
    sort($ids, SORT_STRING);
    [$a, $b] = $ids;
    $base = [
        ...$scope, 'id' => (string) Str::uuid7(), 'kind' => 'direct',
        "created_by_{$suffix}" => $a, "direct_first_{$suffix}" => $a, "direct_second_{$suffix}" => $b,
        'created_at' => now(), 'updated_at' => now(),
    ];
    $reject = static function (string $table, array $data): void {
        expect(fn () => DB::transaction(fn () => DB::table($table)->insert($data)))->toThrow(QueryException::class);
    };
    $reject('chat_conversations', [...$base, "direct_first_{$suffix}" => $b, "direct_second_{$suffix}" => $a]);
    $reject('chat_conversations', [...$base, "direct_second_{$suffix}" => $a]);
    $reject('chat_conversations', [...$base, 'kind' => 'channel']);
    $reject('chat_conversations', [...$base, 'version' => 0]);
    DB::table('chat_conversations')->insert($base);
    $participant = [
        ...$scope, ...chatFoundationGenerationFixture(), 'id' => (string) Str::uuid7(), 'conversation_id' => $base['id'], $suffix => $a,
        'joined_at' => now(), 'created_at' => now(), 'updated_at' => now(),
    ];
    $reject('chat_conversation_participants', [...$participant, 'epoch' => 0]);
    $reject('chat_conversation_participants', array_diff_key($participant, ['admitted_access_revision' => true]));
    foreach (['admitted_access_revision', 'admitted_auth_policy_version', 'admitted_chat_policy_version'] as $field) {
        $reject('chat_conversation_participants', [...$participant, $field => 0]);
        $reject('chat_conversation_participants', [...$participant, $field => 9007199254740991]);
    }
    $reject('chat_conversation_participants', [...$participant, 'admitted_security_version' => -1]);
    $reject('chat_conversation_participants', [...$participant, 'admitted_security_version' => 9007199254740991]);
    $reject('chat_conversation_participants', [...$participant, 'joined_after_sequence' => 4, 'last_read_sequence' => 3]);
    DB::table('chat_conversation_participants')->insert($participant);
    $message = [
        'id' => (string) Str::uuid7(), 'conversation_id' => $base['id'],
        'author_participant_id' => $participant['id'], 'author_epoch' => 1,
        'client_operation_id' => (string) Str::uuid7(), 'sequence' => 1, 'state' => 'active',
        'encrypted_body' => 'synthetic-ciphertext', 'body_key_version' => 'fixture',
        'created_at' => now(), 'updated_at' => now(), 'expires_at' => now()->addDays(7),
    ];
    $reject('chat_conversation_messages', [...$message, 'author_epoch' => 0]);
    $reject('chat_conversation_messages', [...$message, 'sequence' => 0]);
    $reject('chat_conversation_messages', [...$message, 'state' => 'deleted']);
    $reject('chat_conversation_messages', [...$message, 'encrypted_body' => null]);
    $reject('chat_conversation_messages', [...$message, 'body_key_version' => null]);
    DB::table('chat_conversation_messages')->insert($message);
    $operation = [
        'conversation_id' => $base['id'], 'message_id' => $message['id'], 'author_participant_id' => $participant['id'], 'author_epoch' => 1,
        'client_operation_id' => $message['client_operation_id'], 'action' => 'create', 'expected_version' => 0, 'result_version' => 1,
        'encrypted_fingerprint' => 'synthetic-fingerprint', 'fingerprint_key_version' => 'fixture', 'created_at' => now(), 'expires_at' => now()->addMinutes(10),
    ];
    $reject('chat_conversation_message_operations', [...$operation, 'author_participant_id' => (string) Str::uuid7()]);
    $reject('chat_conversation_message_operations', [...$operation, 'author_epoch' => 0]);
    $reject('chat_conversation_message_operations', [...$operation, 'result_version' => 2]);
    $reject('chat_conversation_message_operations', [...$operation, 'encrypted_fingerprint' => '']);
    $reject('chat_conversation_message_operations', [...$operation, 'expires_at' => now()->subMinute()]);
    DB::table('chat_conversation_message_operations')->insert($operation);

    expect(fn () => DB::transaction(fn () => DB::table('chat_conversation_messages')->where('id', $message['id'])->update(['state' => 'deleted'])))->toThrow(QueryException::class);
    DB::table('chat_conversation_messages')->where('id', $message['id'])->update([
        'state' => 'deleted', 'encrypted_body' => null, 'body_key_version' => null, 'deleted_at' => now(),
    ]);
    expect(DB::table('chat_conversation_messages')->where('id', $message['id'])->value('state'))->toBe('deleted');
    expect(fn () => DB::transaction(fn () => DB::table('chat_conversation_participants')->where('id', $participant['id'])->delete()))->toThrow(QueryException::class);
    expect(fn () => DB::transaction(fn () => DB::table('chat_conversations')->where('id', $base['id'])->delete()))->toThrow(QueryException::class);

    if ($teams) {
        $channel = [...$base, 'id' => (string) Str::uuid7(), 'kind' => 'channel',
            "direct_first_{$suffix}" => null, "direct_second_{$suffix}" => null,
            'encrypted_name' => 'synthetic-ciphertext', 'name_key_version' => 'fixture', 'channel_name_index' => str_repeat('b', 64), 'archived_at' => now()];
        $reject('chat_conversations', [...$channel, 'encrypted_name' => null]);
        DB::table('chat_conversations')->insert($channel);
        $reject('chat_conversations', [...$channel, 'id' => (string) Str::uuid7(), 'archived_at' => null]);
    }
});

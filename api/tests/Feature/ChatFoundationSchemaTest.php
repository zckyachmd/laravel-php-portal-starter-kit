<?php

use App\Access\PermissionCatalog;
use App\Chat\ChatPermissionCatalog;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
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

it('installs only inert chat settings and mode-specific empty core tables', function (): void {
    $mode = app(InstallationProfile::class)->verify();
    $settings = app(RuntimeSettings::class)->read(ChatSettings::class);
    expect($settings->enabled)->toBeFalse()
        ->and($settings->oversight_enabled)->toBeFalse()
        ->and($settings->push_allowed)->toBeFalse()
        ->and($settings->email_allowed)->toBeFalse()
        ->and($settings->team_channels_enabled)->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(app(RuntimeSettings::class)->revision('chat')['version'])->toBe(1);

    foreach (['chat_conversations', 'chat_participants', 'chat_messages', 'chat_mentions'] as $table) {
        expect(Schema::hasTable($table))->toBeTrue();
        expect(DB::table($table)->count())->toBe(0);
    }
    expect(Schema::hasColumn('chat_conversations', 'team_id'))->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(Schema::hasColumn('chat_conversations', 'encrypted_name'))->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(Schema::hasColumn('chat_participants', 'membership_id'))->toBe($mode === TeamsMode::TeamWorkspace)
        ->and(Schema::hasColumn('chat_participants', 'user_id'))->toBe($mode === TeamsMode::SingleWorkspace)
        ->and(Schema::hasColumn('chat_messages', 'encrypted_body'))->toBeTrue()
        ->and(Schema::hasColumn('chat_messages', 'body'))->toBeFalse()
        ->and(Schema::hasTable('chat_oversight_grants'))->toBeFalse()
        ->and(Schema::hasTable('chat_delivery_intents'))->toBeFalse();
    $reserved = array_keys(ChatPermissionCatalog::global($mode));
    expect(array_intersect($reserved, array_keys(PermissionCatalog::availableGlobal())))->toBe([])
        ->and(DB::table('permissions')->whereIn('name', $reserved)->exists())->toBeFalse();
    $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($route) => $route->uri());
    expect($routes->contains(fn (string $uri): bool => str_contains($uri, '/chat')))->toBeFalse();
});

it('fails closed on unapproved feature and delivery flags even after a raw fixture mutation', function (): void {
    foreach (['enabled', 'oversight_enabled', 'push_allowed', 'email_allowed'] as $flag) {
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
        'created_by_membership_id' => $member->id, 'created_at' => now(), 'updated_at' => now(),
    ]);
    expect(fn () => DB::transaction(fn () => DB::table('chat_participants')->insert([
        'id' => (string) Str::uuid7(), 'conversation_id' => $conversation,
        'team_id' => $first->id, 'membership_id' => $other->id, 'joined_at' => now(),
        'created_at' => now(), 'updated_at' => now(),
    ])))->toThrow(QueryException::class);
    expect(DB::table('chat_participants')->count())->toBe(0);
});

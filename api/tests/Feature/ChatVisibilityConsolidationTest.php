<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Installation\InstallationProfile;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('stores exact scoped classifications natively and keeps built-in channels unclassified', function (): void {
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $marker = fn () => DB::table('installation_identity')->where('id', 1);
    expect((int) $marker()->value('schema_contract'))->toBe(5);

    expect(Schema::hasTable('chat_space_visibility'))->toBeFalse()
        ->and(Schema::hasColumn('chat_spaces', 'visibility'))->toBe($teams);
    expect(app(InstallationProfile::class)->verify())->toBe(ProductProfile::teamsMode());
    if (! $teams) {
        return;
    }

    $user = User::factory()->create();
    $fixtures = [];
    foreach (['One', 'Two'] as $name) {
        $team = Team::create(['name' => 'Visibility fixture '.$name, 'description' => 'Synthetic']);
        $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false]);
        foreach (['team', 'private', null] as $classification) {
            $id = $classification === null ? DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id') : (string) Str::uuid7();
            DB::table('chat_spaces')->insert(['id' => $id, 'team_id' => $team->id,
                'created_by_membership_id' => $member->id, 'kind' => 'channel',
                'encrypted_name' => 'synthetic-ciphertext', 'name_key_version' => 'fixture',
                'channel_name_index' => hash('sha256', $id), 'created_at' => now(), 'updated_at' => now()]);
            if ($classification === null) {
                DB::table('chat_default_channels')->where('team_id', $team->id)->where('channel_id', $id)
                    ->update(['materialized_space_id' => $id]);
            } else {
                DB::table('chat_spaces')->where('id', $id)->update(['visibility' => $classification]);
            }
            $fixtures[] = ['id' => $id, 'team_id' => $team->id, 'visibility' => $classification];
        }
    }

    expect(DB::table('chat_spaces')->count())->toBe(6);
    foreach ($fixtures as $fixture) {
        $this->assertDatabaseHas('chat_spaces', $fixture);
    }
    expect(DB::table('chat_spaces')->whereNotNull('visibility')->count())->toBe(4)
        ->and(DB::table('chat_spaces')->where('visibility', 'team')->count())->toBe(2)
        ->and(DB::table('chat_spaces')->where('visibility', 'private')->count())->toBe(2)
        ->and(DB::table('chat_spaces')->whereNull('visibility')->count())->toBe(2)
        ->and(DB::table('chat_default_channels')->count())->toBe(2);
    expect(fn () => DB::transaction(fn () => DB::table('chat_spaces')->where('id', $fixtures[0]['id'])
        ->update(['visibility' => 'unknown'])))->toThrow(QueryException::class);
    expect(DB::table('chat_spaces')->where('id', $fixtures[0]['id'])->value('visibility'))->toBe('team');
});

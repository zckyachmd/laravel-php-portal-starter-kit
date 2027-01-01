<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

it('installs canonical Chat spaces alongside direct tables without granting access or materializing any teams', function (): void {
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    foreach (['chat_spaces', 'chat_space_participants', 'chat_space_invitations', 'chat_space_messages', 'chat_space_message_operations', 'chat_space_events'] as $table) {
        expect(Schema::hasTable($table))->toBeTrue()->and(DB::table($table)->count())->toBe(0);
    }
    foreach (['chat_default_channels', 'chat_space_notice_sources'] as $table) {
        expect(Schema::hasTable($table))->toBe($teams);
    }
    expect(Schema::hasTable('chat_space_visibility'))->toBeFalse()
        ->and(Schema::hasColumn('chat_spaces', 'visibility'))->toBe($teams);
    expect(Schema::hasColumn('chat_space_participants', 'membership_id'))->toBe($teams)
        ->and(Schema::hasColumn('chat_space_participants', 'user_id'))->toBe(! $teams)
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse()
        ->and(DB::table('model_has_roles')->count())->toBe(0)
        ->and(DB::table('role_has_permissions')->count())->toBe(0);
});

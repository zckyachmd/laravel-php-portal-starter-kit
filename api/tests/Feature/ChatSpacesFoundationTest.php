<?php

use App\Actions\Chat\Spaces\AdmitChatSpaceParticipant;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Chat\Spaces\ChatSpacePermissionCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Settings\ChatSpacesSettings;
use App\Support\Chat\ChatScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('adds empty default-off space schema without changing installed direct scope or granting new permissions', function () {
    $mode = app(InstallationProfile::class)->verify();
    foreach (['chat_spaces', 'chat_space_participants', 'chat_space_invitations', 'chat_space_messages', 'chat_space_message_operations', 'chat_space_events'] as $table) {
        expect(Schema::hasTable($table))->toBeTrue()->and(DB::table($table)->count())->toBe(0);
    }
    $settings = app(ChatSpacesSettings::class);
    expect($settings->channels_enabled)->toBeFalse()->and($settings->private_groups_enabled)->toBeFalse()->and($settings->max_private_groups)->toBe(20);
    expect(Schema::hasColumn('chat_spaces', 'team_id'))->toBe($mode === TeamsMode::TeamWorkspace);
    expect(Schema::hasColumn('chat_space_participants', 'membership_id'))->toBe($mode === TeamsMode::TeamWorkspace);
    expect(Schema::hasColumn('chat_space_invitations', 'recipient_user_id'))->toBe($mode === TeamsMode::SingleWorkspace);
    $registered = app(AddonPermissions::class);
    foreach ([ChatSpaceKind::Channel, ChatSpaceKind::PrivateGroup] as $kind) {
        $reserved = ChatSpacePermissionCatalog::required($mode, $kind, ChatSpaceCapability::Create);
        expect($registered->registered(AddonKey::Chat))->toBeFalse();
        if ($mode === TeamsMode::TeamWorkspace) {
            expect(array_diff($reserved, $registered->team(AddonKey::Chat)))->toBeEmpty();
        } else {
            expect($registered->team(AddonKey::Chat))->toBeEmpty();
        }
    }
    expect(DB::table('chat_conversations')->count())->toBe(0)->and(DB::table('chat_conversation_messages')->count())->toBe(0);
});

it('does not admit anyone to default-off spaces or expose membership through unrelated direct permission', function () {
    $mode = app(InstallationProfile::class)->verify();
    $scope = ChatScope::forMode($mode, $mode === TeamsMode::TeamWorkspace ? (string) Str::uuid7() : null);
    $action = app(AdmitChatSpaceParticipant::class);
    expect(fn () => $action->joinChannel(Request::create('/synthetic-space'), $scope, (string) Str::uuid7(), 1, null))->toThrow(ChatAdmissionDenied::class);
    expect(DB::table('chat_space_participants')->count())->toBe(0);
});

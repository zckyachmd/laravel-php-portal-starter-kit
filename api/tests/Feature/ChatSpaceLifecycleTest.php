<?php

use App\Actions\Chat\Spaces\AdmitChatSpaceParticipant;
use App\Actions\Chat\Spaces\ManageChatSpace;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AdmissionAccess;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Chat\Admission\ChatScopedPermissions;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Chat\Spaces\ChatSpaceAuthority;
use App\Services\Chat\Spaces\ChatSpaceName;
use App\Services\Chat\Spaces\ChatSpacePermissionCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Modules\Addons\AddonRuntimeAdapter;
use App\Services\Modules\Addons\AddonRuntimeRegistry;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\ChatScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/** Fixture adapter only. Production runtime remains explicitly direct-only. */
function testChatSpacesServices(): array
{
    setForceMfaFixture(false);
    setRuntimeFixture('chat', ['enabled' => true]);
    setRuntimeFixture('chat_spaces', ['channels_enabled' => true, 'private_groups_enabled' => true]);
    $mode = app(InstallationProfile::class)->verifyMarker();
    if ($mode !== TeamsMode::TeamWorkspace) {
        test()->markTestSkipped('Teams OFF is direct-only.');
    }
    $adapter = new class($mode) implements AddonRuntimeAdapter
    {
        public function __construct(private TeamsMode $mode) {}

        public function key(): AddonKey
        {
            return AddonKey::Chat;
        }

        public function settingsClass(): string
        {
            return ChatSettings::class;
        }

        public function applicationPermissions(): array
        {
            return $this->mode === TeamsMode::SingleWorkspace ? $this->definitions() : ['teams.chat.channels.manage', 'teams.chat.groups.manage'];
        }

        public function teamPermissions(): array
        {
            return $this->mode === TeamsMode::TeamWorkspace ? $this->definitions() : [];
        }

        public function deploymentAvailable(): bool
        {
            return true;
        }

        public function settingsRouteKey(): ?string
        {
            return null;
        }

        public function policyChanged(User $actor, bool $enabled, int $version): void {}

        private function definitions(): array
        {
            $keys = [];
            foreach (ChatSpaceKind::cases() as $kind) {
                foreach (ChatSpaceCapability::cases() as $capability) {
                    $keys = [...$keys, ...ChatSpacePermissionCatalog::required($this->mode, $kind, $capability)];
                }
            }

            return array_values(array_unique($keys));
        }
    };
    $registry = new AddonRuntimeRegistry([$adapter]);
    $permissions = new AddonPermissions($registry);
    DB::transaction(fn () => $permissions->register(AddonKey::Chat));
    $runtime = app(RuntimeSettings::class);
    $session = app(PortalSession::class);
    $installation = app(InstallationProfile::class);
    $policy = new AddonPolicy($registry, $permissions, $runtime, app(AdmissionAccess::class), $session);
    $keys = new class implements ChatKeySource
    {
        private ChatKeyRing $current;

        public function __construct()
        {
            $this->current = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'v1', ['v1' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->current;
        }
    };
    $authority = new ChatSpaceAuthority($installation, $runtime, $policy, $session, new ChatScopedPermissions($permissions, $installation), $keys);
    $snapshots = app(ChatAdmissionSnapshotReader::class);

    return [new ManageChatSpace($authority, $snapshots, new ChatSpaceName($keys)), new AdmitChatSpaceParticipant($authority, $snapshots), $mode];
}

function testChatSpaceActor(TeamsMode $mode, ?Team $team, array $capabilities): array
{
    $user = User::factory()->create();
    $user->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    $required = [];
    foreach (ChatSpaceKind::cases() as $kind) {
        foreach ($capabilities as $capability) {
            $required = [...$required, ...ChatSpacePermissionCatalog::required($mode, $kind, $capability)];
        }
    }
    $required = array_values(array_unique($required));
    if ($team === null) {
        $user->givePermissionTo($required);

        return [$user->refresh(), (string) $user->id];
    }
    $membership = TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Synthetic space role '.$user->id, 'active' => true]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $membership->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($required as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => $key]);
    }

    return [$user->refresh(), (string) $membership->id];
}

function testChatSpaceRequest(User $actor): Request
{
    Auth::guard('web')->setUser($actor);
    $request = Request::create('/synthetic-space');
    $session = new Store('spaces-test-only', new ArraySessionHandler(120), Str::random(40));
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($actor));
    $request->setLaravelSession($session);

    return $request;
}

it('creates encrypted scoped channels, admits prospective participants and enforces manager transfer before leave', function () {
    [$manage, $admit, $mode] = testChatSpacesServices();
    $team = $mode === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic space team']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    [$owner] = testChatSpaceActor($mode, $team, ChatSpaceCapability::cases());
    [$member] = testChatSpaceActor($mode, $team, [ChatSpaceCapability::Manage]);
    $kind = ChatSpaceKind::Channel;
    $created = $manage->create(testChatSpaceRequest($owner), $scope, $kind, 'Team Notes', 1);
    expect(DB::table('chat_spaces')->where('id', $created['id'])->value('encrypted_name'))->not->toContain('Team Notes');
    expect(fn () => $manage->create(testChatSpaceRequest($owner), $scope, $kind, 'TEAM NOTES', 1))->toThrow(ChatAdmissionDenied::class);
    $participant = $admit->joinChannel(testChatSpaceRequest($member), $scope, $created['id'], 1, null);
    expect($participant->window->epoch)->toBe(1);
    expect(fn () => $admit->leave(testChatSpaceRequest($owner), $scope, $kind, $created['id'], 2, 1))->toThrow(ChatAdmissionDenied::class);
    expect($manage->transfer(testChatSpaceRequest($owner), $scope, $kind, $created['id'], 2, 1, $participant->participantId, 1))->toBe(3);
    $admit->leave(testChatSpaceRequest($owner), $scope, $kind, $created['id'], 3, 1);
    expect(fn () => $manage->archive(testChatSpaceRequest($owner), $scope, $kind, $created['id'], 4, 1))->toThrow(ChatAdmissionDenied::class);
    expect($manage->archive(testChatSpaceRequest($member), $scope, $kind, $created['id'], 4, 1))->toBe(5);
    expect(DB::table('chat_space_events')->where('space_id', $created['id'])->orderBy('roster_version')->pluck('action')->all())->toBe(['created', 'joined', 'manager.transferred', 'left', 'archived']);
});

it('accepts only the exact current private-group invite, closes removed history and never restores it on rejoin', function () {
    [$manage, $admit, $mode] = testChatSpacesServices();
    $team = $mode === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic private team']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    [$owner] = testChatSpaceActor($mode, $team, ChatSpaceCapability::cases());
    [$member, $identity] = testChatSpaceActor($mode, $team, [ChatSpaceCapability::View]);
    [$other, $otherIdentity] = testChatSpaceActor($mode, $team, [ChatSpaceCapability::View]);
    $kind = ChatSpaceKind::PrivateGroup;
    $created = $manage->create(testChatSpaceRequest($owner), $scope, $kind, 'Private synthetic group', 1);
    $invite = $manage->invite(testChatSpaceRequest($owner), $scope, $created['id'], 1, 1, $identity, null);
    expect(fn () => $admit->acceptGroupInvitation(testChatSpaceRequest($other), $scope, $created['id'], 2, null, $invite['id'], 1))->toThrow(ChatAdmissionDenied::class);
    $joined = $admit->acceptGroupInvitation(testChatSpaceRequest($member), $scope, $created['id'], 2, null, $invite['id'], 1);
    expect($joined->window->epoch)->toBe(1);
    expect($manage->removeMember(testChatSpaceRequest($owner), $scope, $kind, $created['id'], 3, 1, $joined->participantId, 1))->toBe(4);
    expect(fn () => $admit->current(testChatSpaceRequest($member), $scope, $kind, $created['id'], 1))->toThrow(ChatAdmissionDenied::class);
    DB::table('chat_spaces')->where('id', $created['id'])->update(['last_sequence' => 9]); // synthetic high-watermark only
    $inviteAgain = $manage->invite(testChatSpaceRequest($owner), $scope, $created['id'], 4, 1, $identity, 2);
    $again = $admit->acceptGroupInvitation(testChatSpaceRequest($member), $scope, $created['id'], 5, 1, $inviteAgain['id'], 3);
    expect($again->participantId)->toBe($joined->participantId)->and($again->window->epoch)->toBe(2)->and($again->window->contains(9))->toBeFalse();
    $pending = $manage->invite(testChatSpaceRequest($owner), $scope, $created['id'], 6, 1, $otherIdentity, null);
    expect($manage->decline(testChatSpaceRequest($other), $scope, $created['id'], 7, $pending['id'], 1))->toBe(8);
    $pending = $manage->invite(testChatSpaceRequest($owner), $scope, $created['id'], 8, 1, $otherIdentity, 2);
    expect($manage->revoke(testChatSpaceRequest($owner), $scope, $created['id'], 9, 1, $pending['id'], 3))->toBe(10);
    expect(fn () => $admit->acceptGroupInvitation(testChatSpaceRequest($other), $scope, $created['id'], 10, null, $pending['id'], 3))->toThrow(ChatAdmissionDenied::class);
    expect(DB::table('chat_space_participants')->where('space_id', $created['id'])->count())->toBe(2);
    expect(DB::table('chat_space_events')->where('space_id', $created['id'])->count())->toBe(10);
});

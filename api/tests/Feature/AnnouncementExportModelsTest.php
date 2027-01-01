<?php

use App\Models\Announcement;
use App\Models\OperationExport;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('hydrates announcement ownership and export state without exposing encrypted payloads', function (): void {
    [$author, $editor] = User::factory()->count(2)->create();
    $announcementId = (string) Str::uuid7();
    DB::table('announcements')->insert([
        'id' => $announcementId, 'scope_kind' => 'global', 'status' => 'published',
        'title' => 'Fixture', 'body_markdown' => 'Test', 'expiry_days' => 1,
        'pinned' => true, 'notify_recipients' => false,
        'publish_generation' => 1, 'published_at' => now(),
        'created_by' => $author->id, 'updated_by' => $editor->id,
    ]);
    $announcement = Announcement::query()->findOrFail($announcementId);
    expect($announcement->author->id)->toBe($author->id)
        ->and($announcement->editor->id)->toBe($editor->id)
        ->and($announcement->publish_generation)->toBe(1)
        ->and($announcement->pinned)->toBeTrue()
        ->and($announcement->notify_recipients)->toBeFalse()
        ->and($announcement->published_at)->toBeInstanceOf(CarbonImmutable::class);
    $base = [
        'scope_key' => 'app', 'projection' => 'news-readers', 'state' => 'queued',
        'encrypted_filters' => 'fixture', 'encrypted_csv' => 'fixture', 'encrypted_xlsx' => 'fixture',
        'announcement_id' => $announcementId, 'publish_generation' => 1,
        'actor_access_revision' => 7, 'row_count' => 2, 'expires_at' => now()->addDay(),
    ];
    $id = (string) Str::uuid7();
    DB::table('operation_exports')->insert([
        $base + ['id' => $id, 'actor_user_id' => $author->id],
        $base + ['id' => (string) Str::uuid7(), 'actor_user_id' => $editor->id],
        ['expires_at' => now()->subDay()] + $base + ['id' => (string) Str::uuid7(), 'actor_user_id' => $author->id],
        ['state' => 'ready'] + $base + ['id' => (string) Str::uuid7(), 'actor_user_id' => $author->id],
    ]);
    $export = OperationExport::query()->ownedBy($author)->unexpired()->processing()->sole();
    expect($export->id)->toBe($id)
        ->and($export->actor->id)->toBe($author->id)
        ->and($export->announcement->id)->toBe($announcementId)
        ->and($export->actor_access_revision)->toBe(7)
        ->and($export->row_count)->toBe(2)
        ->and($export->expires_at)->toBeInstanceOf(CarbonImmutable::class)
        ->and($export->toArray())->not->toHaveKeys(['encrypted_filters', 'encrypted_csv', 'encrypted_xlsx']);
});

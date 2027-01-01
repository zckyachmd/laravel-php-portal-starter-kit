<?php

namespace App\Actions\Announcements;

use App\Queries\Announcements\AnnouncementReaderQuery;
use App\Services\Access\AccessMutationLock;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Authorized current-scope projection only. No inbox, provider delivery or public route binding. */
final class RecordAnnouncementReadReceipt
{
    public function __construct(private readonly AnnouncementReaderQuery $reader, private readonly StoreAnnouncementReadReceipt $receipts) {}

    public function execute(Request $request, string $id, int $generation): void
    {
        abort_unless(Str::isUuid($id) && $generation > 0, 404);
        DB::transaction(function () use ($request, $id, $generation): void {
            AccessMutationLock::acquire();
            [$query, $context] = $this->reader->authorizedQuery($request);
            $row = $query->where('announcement.id', $id)->first();
            abort_unless($row !== null && (int) $row->publish_generation === $generation, 404);
            $this->reader->assertCurrent($request, $context, [$id]);
            $this->receipts->execute($id, $generation, $context['actor']);
        });
    }
}

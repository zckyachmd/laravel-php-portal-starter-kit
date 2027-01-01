<?php

namespace App\Services\Mail;

use App\Models\MailDelivery;
use App\Models\MailDeliveryAttempt;
use App\Models\MailDeliveryRecipient;
use App\Models\User;
use App\Services\Operations\OperationsAccess;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class MailDeliveryMonitor
{
    public function __construct(
        private readonly OperationsAccess $operations,
        private readonly MailDeliveryMonitorAccess $access,
    ) {}

    /** @return Builder<MailDelivery> */
    private function visible(): Builder
    {
        return MailDelivery::query()->useWritePdo()->monitorVisible();
    }

    public function listing(User $actor, array $input): array
    {
        $query = $this->visible()->select('mail_deliveries.id', 'mail_deliveries.source', 'mail_deliveries.subject', 'mail_deliveries.state', 'mail_deliveries.attempt_count', 'mail_deliveries.created_at', 'mail_deliveries.updated_at');
        if (isset($input['source'])) {
            $query->where('mail_deliveries.source', $input['source']);
        }
        if (isset($input['state'])) {
            $query->where('mail_deliveries.state', $input['state']);
        }
        $range = $this->operations->range($actor, $input, 90);
        $query->where('mail_deliveries.created_at', '>=', $range['start'])->where('mail_deliveries.created_at', '<', $range['end']);
        if (filled($input['search'] ?? null)) {
            $search = Str::lower($input['search']);
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $search).'%';
            $query->where(function (Builder $query) use ($search, $pattern): void {
                $query->whereRaw("LOWER(mail_deliveries.subject) LIKE ? ESCAPE '!'", [$pattern]);
                if (Str::isUuid($search)) {
                    $query->orWhere('mail_deliveries.id', $search);
                }
            });
        }
        // Count the entire authorized, filtered result without loading rows or recipient addresses.
        $counts = (clone $query)->toBase()->select('mail_deliveries.state')->selectRaw('COUNT(*) as aggregate')
            ->groupBy('mail_deliveries.state')->pluck('aggregate', 'state');
        $stats = ['total' => (int) $counts->sum(), 'accepted' => (int) $counts->get('accepted', 0),
            'pending' => (int) $counts->get('queued', 0) + (int) $counts->get('processing', 0),
            'failed' => (int) $counts->get('failed', 0), 'uncertain' => (int) $counts->get('uncertain', 0),
            'skipped' => (int) $counts->get('skipped', 0)];
        $order = ($input['sort'] ?? 'newest') === 'oldest' ? 'asc' : 'desc';
        $page = $query->orderBy('mail_deliveries.created_at', $order)->orderBy('mail_deliveries.id', $order)
            ->paginate($input['per_page'] ?? 20, page: $input['page'] ?? 1, total: $stats['total']);
        $ids = collect($page->items())->pluck('id');
        $recipients = MailDeliveryRecipient::query()->useWritePdo()->whereIn('delivery_id', $ids)
            ->toAndCc()->orderBy('kind', 'desc')->orderBy('id')
            ->get(['delivery_id', 'masked_address'])->groupBy('delivery_id');
        $rows = collect($page->items())->map(function (MailDelivery $row) use ($recipients): array {
            $visible = $recipients->get($row->id, collect());

            return [...$row->monitorSummary(), 'recipient' => $visible->first()?->masked_address,
                'recipient_count' => $visible->count()];
        })->all();

        return ['data' => $rows, 'page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total(), 'stats' => $stats,
            'can_detail' => $this->access->permits($actor, MailDeliveryPermissionCatalog::DETAIL)];
    }

    public function detail(Request $request, User $actor, string $id): array
    {
        $row = $this->visible()->where('mail_deliveries.id', $id)->first([
            'id', 'source', 'subject', 'state', 'attempt_count', 'created_at', 'updated_at', 'requested_at',
            'failure_code', 'preview_expires_at', 'preview_html', 'preview_text', 'source_reference', 'source_generation', 'accepted_at',
        ]);
        abort_unless($row !== null, 404);
        $previewAvailable = $row->previewAvailable();
        $attempts = $row->attempts()->orderByDesc('number')->limit(20)
            ->get(['number', 'state', 'started_at', 'finished_at', 'failure_code'])
            ->map(fn (MailDeliveryAttempt $attempt): array => $attempt->monitorProjection())->all();

        return [...$row->monitorSummary(), 'failure_code' => $row->failure_code, 'preview_available' => $previewAvailable,
            'history' => $this->history($row, $attempts),
            'recipients' => ['to' => $this->recipients($id, 'to', 1), 'cc' => $this->recipients($id, 'cc', 1)],
            'attempts' => $attempts,
            'can_reveal' => $this->access->permits($actor, MailDeliveryPermissionCatalog::REVEAL),
            // Only a capability, never BCC presence, count, IDs or search matches.
            'can_view_bcc' => $this->access->permits($actor, MailDeliveryPermissionCatalog::BCC),
            'can_retry' => app(MailDeliveryReissue::class)->can($request, $actor, $row, 'retry'),
            'can_resend' => app(MailDeliveryReissue::class)->can($request, $actor, $row, 'resend')];
    }

    /** The monitor returns only the retained, redacted preview and audits authorized access. */
    public function preview(User $actor, string $id): array
    {
        $row = $this->visible()->where('mail_deliveries.id', $id)->first(['id', 'preview_expires_at', 'preview_html', 'preview_text']);
        $html = $row?->preview_html;
        $text = $row?->preview_text;
        abort_unless($row !== null && now()->lt($row->preview_expires_at) && is_string($html) && is_string($text), 404);
        $preview = ['html' => Crypt::decryptString($html), 'text' => Crypt::decryptString($text),
            'expires_at' => $row->preview_expires_at->toIso8601String()];
        $this->audit($actor, $id, 'preview_viewed', 'Reviewed redacted message preview');

        return $preview;
    }

    /** Use persisted timestamps only; old records have no separate request timestamp. */
    private function history(MailDelivery $row, array $attempts): array
    {
        $events = [
            ['event' => 'requested', 'at' => $row->requested_at?->toIso8601String(), 'attempt' => null, 'failure_code' => null],
            ['event' => 'queued', 'at' => Carbon::parse($row->created_at)->toIso8601String(), 'attempt' => null, 'failure_code' => null],
        ];
        foreach (array_reverse($attempts) as $attempt) {
            $events[] = ['event' => 'processing', 'at' => $attempt['started_at'], 'attempt' => $attempt['number'], 'failure_code' => null];
            if ($attempt['finished_at'] !== null && in_array($attempt['state'], ['accepted', 'failed', 'uncertain', 'skipped'], true)) {
                $events[] = ['event' => $attempt['state'], 'at' => $attempt['finished_at'], 'attempt' => $attempt['number'], 'failure_code' => $attempt['failure_code']];
            }
        }
        if ($row->state === 'skipped' && $attempts === [] && $row->failure_code === 'queue_expired') {
            $events[] = ['event' => 'skipped', 'at' => Carbon::parse($row->updated_at)->toIso8601String(), 'attempt' => null, 'failure_code' => $row->failure_code];
        }

        return $events;
    }

    public function recipients(string $id, string $kind, int $page, ?string $search = null): array
    {
        abort_unless(in_array($kind, ['to', 'cc', 'bcc'], true) && $this->visible()->where('mail_deliveries.id', $id)
            ->when($kind === 'bcc', fn (Builder $query) => $query->where('mail_deliveries.preview_expires_at', '>', now()))->exists(), 404);
        $query = MailDeliveryRecipient::query()->useWritePdo()->where('delivery_id', $id)->where('kind', $kind);
        if (filled($search)) {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->whereRaw("LOWER(masked_address) LIKE ? ESCAPE '!'", [$pattern]);
        }
        $result = $query->orderBy('id')->paginate(10, ['id', 'masked_address'], page: $page);

        return ['data' => $result->getCollection()->map(fn (MailDeliveryRecipient $recipient): array => $recipient->maskedProjection())->all(), 'page' => $result->currentPage(), 'per_page' => $result->perPage(), 'total' => $result->total()];
    }

    public function reveal(User $actor, string $id, string $recipientId, string $reason): string
    {
        $row = $this->visible()->where('mail_deliveries.id', $id)->first(['id', 'preview_expires_at']);
        abort_unless($row !== null && now()->lt($row->preview_expires_at), 404);
        $recipient = $row->recipients()->where('id', $recipientId)->first(['kind', 'encrypted_address']);
        abort_unless($recipient !== null && is_string($recipient->encrypted_address)
            && ($recipient->kind !== 'bcc' || $this->access->permits($actor, MailDeliveryPermissionCatalog::BCC)), 404);
        $address = Crypt::decryptString($recipient->encrypted_address);
        $this->audit($actor, $id, 'recipient_revealed', $reason, $recipientId);

        return $address;
    }

    public function audit(User $actor, string $id, string $action, string $reason, ?string $recipientId = null): void
    {
        abort_unless($this->visible()->where('mail_deliveries.id', $id)->exists(), 404);
        DB::table('mail_delivery_access_events')->insert([
            'id' => (string) Str::uuid7(), 'delivery_id' => $id, 'recipient_id' => $recipientId,
            'actor_user_id' => $actor->getKey(), 'action' => $action, 'encrypted_reason' => Crypt::encryptString($reason),
            'created_at' => now(),
        ]);
    }
}

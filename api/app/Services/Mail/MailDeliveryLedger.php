<?php

namespace App\Services\Mail;

use App\Enums\Mail\MailDeliveryOutcome;
use App\Enums\Mail\MailDeliverySource;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use LogicException;

final class MailDeliveryLedger
{
    /**
     * @param  list<array{kind:string,address:string}>  $recipients  Input recipient roles are validated at this boundary.
     */
    public function queue(MailDeliverySource $source, array $recipients, ?string $sourceReference = null, ?string $accountId = null, ?string $intentId = null, ?int $sourceGeneration = null, ?CarbonInterface $requestedAt = null): string
    {
        if (count($recipients) < 1 || count($recipients) > 100
            || ($sourceReference !== null && ! Str::isUuid($sourceReference))
            || ($intentId !== null && ! Str::isUuid($intentId))
            || ($sourceGeneration !== null && $sourceGeneration < 1)) {
            throw new InvalidArgumentException('Invalid mail delivery recipients or source.');
        }
        $normalized = [];
        foreach ($recipients as $recipient) {
            if (! in_array($recipient['kind'], ['to', 'cc', 'bcc'], true)
                || strlen($recipient['address']) > 254
                || filter_var($recipient['address'], FILTER_VALIDATE_EMAIL) === false) {
                throw new InvalidArgumentException('Invalid mail delivery recipient.');
            }
            $identity = Str::lower($recipient['address']);
            if (isset($normalized[$identity])) {
                throw new InvalidArgumentException('Ambiguous mail delivery recipient.');
            }
            $normalized[$identity] = $recipient;
        }
        $id = $intentId ?? (string) Str::uuid7();
        DB::transaction(function () use ($id, $source, $sourceReference, $accountId, $normalized, $sourceGeneration, $requestedAt): void {
            $now = now();
            $inserted = DB::table('mail_deliveries')->insertOrIgnore([
                'id' => $id,
                'source' => $source->value,
                'source_reference' => $sourceReference,
                'account_id' => $accountId,
                'state' => 'queued',
                'source_generation' => $sourceGeneration,
                'claim_by' => $now->copy()->addDay(),
                'expires_at' => $now->copy()->addDays(90),
                'preview_expires_at' => $now->copy()->addDays(30),
                'requested_at' => $requestedAt !== null && $requestedAt->lte($now) ? $requestedAt : null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            if ($inserted !== 1) {
                // The caller supplies a stable job-generated identity. A repeat cannot rewrite the original intent.
                $existing = DB::table('mail_deliveries')->where('id', $id)->first();
                if ($existing === null || $existing->source !== $source->value || $existing->source_reference !== $sourceReference
                    || ($existing->account_id === null ? null : (string) $existing->account_id) !== $accountId
                    || ($existing->source_generation === null ? null : (int) $existing->source_generation) !== $sourceGeneration) {
                    throw new LogicException('Mail delivery intent conflicts with its source.');
                }

                return;
            }
            foreach ($normalized as $recipient) {
                // Suppress the domain too: a masked local part alone can identify an organization.
                DB::table('mail_delivery_recipients')->insert([
                    'id' => (string) Str::uuid7(),
                    'delivery_id' => $id,
                    'kind' => $recipient['kind'],
                    'encrypted_address' => Crypt::encryptString($recipient['address']),
                    'masked_address' => mb_substr($recipient['address'], 0, 1).'•••@•••',
                    'created_at' => $now,
                ]);
            }
        });

        return $id;
    }

    /** Claims only a previously committed intent. Never send inside this transaction. */
    public function claim(string $id): ?string
    {
        $this->requireOutsideTransaction();

        return DB::transaction(function () use ($id): ?string {
            $row = DB::table('mail_deliveries')->where('id', $id)->lockForUpdate()->first();
            if ($row === null || $row->state !== 'queued' || now()->gte(Carbon::parse($row->claim_by))) {
                return null;
            }
            $attempt = (string) Str::uuid7();
            $now = now();
            DB::table('mail_delivery_attempts')->insert([
                'id' => $attempt,
                'delivery_id' => $id,
                'number' => 1,
                'state' => 'processing',
                'started_at' => $now,
            ]);
            DB::table('mail_deliveries')->where('id', $id)->update([
                'state' => 'processing',
                'attempt_count' => 1,
                'updated_at' => $now,
            ]);

            return $attempt;
        });
    }

    /** Only a proven pre-transport failure is Failed; all ambiguous acceptance is Uncertain. */
    public function finish(string $id, string $attempt, MailDeliveryOutcome $outcome): bool
    {
        $this->requireOutsideTransaction();

        return DB::transaction(function () use ($id, $attempt, $outcome): bool {
            $row = DB::table('mail_deliveries')->where('id', $id)->lockForUpdate()->first();
            if ($row === null || $row->state !== 'processing') {
                return false;
            }
            $now = now();
            $updated = DB::table('mail_delivery_attempts')->where('delivery_id', $id)->where('id', $attempt)
                ->where('state', 'processing')->update([
                    'state' => $outcome->value,
                    'finished_at' => $now,
                    'failure_code' => $outcome->failureCode(),
                ]);
            if ($updated !== 1) {
                return false;
            }
            DB::table('mail_deliveries')->where('id', $id)->update([
                'state' => $outcome->value,
                'accepted_at' => $outcome === MailDeliveryOutcome::Accepted ? $now : null,
                'failure_code' => $outcome->failureCode(),
                'updated_at' => $now,
            ]);

            return true;
        });
    }

    /** Recover an interrupted attempt without ever guessing or issuing a second send. */
    public function recoverInterrupted(): int
    {
        $this->requireOutsideTransaction();
        $bound = now()->subMinutes(5);
        $attempts = DB::table('mail_delivery_attempts')
            ->where('state', 'processing')->where('started_at', '<', $bound)
            ->orderBy('started_at')->limit(100)->get(['id', 'delivery_id']);
        $recovered = 0;
        foreach ($attempts as $attempt) {
            if ($this->finish($attempt->delivery_id, $attempt->id, MailDeliveryOutcome::Uncertain)) {
                $recovered++;
            }
        }

        $queued = DB::table('mail_deliveries')->where('state', 'queued')->where('claim_by', '<=', now())
            ->orderBy('claim_by')->limit(100)->pluck('id');
        DB::table('mail_deliveries')->whereIn('id', $queued)->where('state', 'queued')->where('claim_by', '<=', now())
            ->update(['state' => 'skipped', 'failure_code' => 'queue_expired', 'updated_at' => now()]);

        return $recovered;
    }

    /** Bound each maintenance run; never expose expired addresses through a reader. */
    public function purgeExpired(): void
    {
        $this->requireOutsideTransaction();
        $now = now();
        $previewIds = DB::table('mail_deliveries')->where('preview_expires_at', '<=', $now)
            ->where(function ($query): void {
                $query->whereNotNull('preview_html')->orWhereNotNull('preview_text')->orWhereIn('id', DB::table('mail_delivery_recipients')->whereNotNull('encrypted_address')->select('delivery_id'));
            })
            ->limit(100)->pluck('id');
        DB::table('mail_delivery_recipients')->whereIn('delivery_id', $previewIds)->update(['encrypted_address' => null]);
        DB::table('mail_deliveries')->whereIn('id', $previewIds)->update(['preview_html' => null, 'preview_text' => null, 'template_hash' => null]);
        $expired = DB::table('mail_deliveries')->where('expires_at', '<=', $now)
            ->whereNot('state', 'processing')->limit(100)->pluck('id');
        DB::table('mail_deliveries')->whereIn('id', $expired)->delete();
        $auditIds = DB::table('mail_delivery_access_events')->where('created_at', '<=', $now->copy()->subDays(90))
            ->limit(100)->pluck('id');
        DB::table('mail_delivery_access_events')->whereIn('id', $auditIds)->delete();
    }

    private function requireOutsideTransaction(): void
    {
        if (DB::transactionLevel() !== 0) {
            throw new LogicException('Mail delivery transport must not run in a ledger transaction.');
        }
    }
}

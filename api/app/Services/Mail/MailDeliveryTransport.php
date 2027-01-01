<?php

namespace App\Services\Mail;

use App\Enums\Mail\MailDeliveryOutcome;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use LogicException;
use RuntimeException;
use Symfony\Component\Mime\Email;
use Throwable;

/** A single synchronous transport invocation, scoped to one durable intent. */
final class MailDeliveryTransport
{
    /** @var array<string, list<string>> */
    private array $expected = [];

    private ?string $activeId = null;

    private ?string $started = null;

    private bool $accepted = false;

    public function __construct(private readonly MailDeliveryLedger $ledger) {}

    public function run(string $id, callable $send): ?MailDeliveryOutcome
    {
        if ($this->activeId !== null) {
            throw new LogicException('Nested mail delivery is not supported.');
        }
        $attempt = $this->ledger->claim($id);
        if ($attempt === null) {
            return null;
        }

        $this->activeId = $id;
        try {
            $this->expected = ['to' => [], 'cc' => [], 'bcc' => []];
            $recipients = DB::table('mail_delivery_recipients')->where('delivery_id', $id)->get();
            foreach ($recipients as $recipient) {
                if (! isset($this->expected[$recipient->kind]) || ! is_string($recipient->encrypted_address)) {
                    throw new RuntimeException('Mail recipient snapshot is unavailable.');
                }
                $this->expected[$recipient->kind][] = Crypt::decryptString($recipient->encrypted_address);
            }
            foreach ($this->expected as &$addresses) {
                sort($addresses);
            }
            unset($addresses);
            if ($recipients->isEmpty()) {
                throw new RuntimeException('Mail recipient snapshot is unavailable.');
            }

            $send();
            $outcome = $this->accepted
                ? MailDeliveryOutcome::Accepted
                : ($this->started === null ? MailDeliveryOutcome::Skipped : MailDeliveryOutcome::Uncertain);
        } catch (Throwable) {
            // No exception message or transport metadata is retained.
            $outcome = $this->accepted
                ? MailDeliveryOutcome::Accepted
                : ($this->started === null ? MailDeliveryOutcome::Failed : MailDeliveryOutcome::Uncertain);
        } finally {
            $this->activeId = null;
            $this->started = null;
            $this->accepted = false;
            $this->expected = [];
        }

        if (! $this->ledger->finish($id, $attempt, $outcome)) {
            throw new RuntimeException('Mail delivery outcome could not be recorded.');
        }

        return $outcome;
    }

    public function beforeSend(MessageSending $event): void
    {
        $mailer = $event->data['mailer'] ?? null;
        app(TransactionalMail::class)->assertDelivery(is_string($mailer) ? $mailer : null);
        if ($this->activeId === null || $this->started !== null) {
            throw new RuntimeException('A claimed mail delivery intent is required.');
        }
        $message = $event->message;
        $actual = $this->recipients($message);
        if ($actual !== $this->expected) {
            throw new RuntimeException('Mail delivery recipients changed.');
        }

        app(MailDeliveryPreview::class)->capture($this->activeId, $event);
        $this->started = $this->fingerprint($message);
    }

    /** @return array<string, list<string>> */
    private function recipients(Email $message): array
    {
        $actual = [
            'to' => array_map(fn ($address): string => $address->getAddress(), $message->getTo()),
            'cc' => array_map(fn ($address): string => $address->getAddress(), $message->getCc()),
            'bcc' => array_map(fn ($address): string => $address->getAddress(), $message->getBcc()),
        ];
        foreach ($actual as &$addresses) {
            sort($addresses);
        }
        unset($addresses);

        return $actual;
    }

    private function fingerprint(Email $message): string
    {
        // Symfony SMTP clones the message. Compare content and recipients in memory only, not object identity.
        return hash('sha256', serialize([$message->getSubject(), $message->getHtmlBody(), $message->getTextBody(), $this->recipients($message)]));
    }

    public function afterSend(MessageSent $event): void
    {
        $original = $event->sent->getSymfonySentMessage()->getOriginalMessage();
        if ($this->activeId === null || $this->started === null || ! $original instanceof Email
            || ! hash_equals($this->started, $this->fingerprint($original))) {
            throw new RuntimeException('Mail delivery acceptance cannot be matched.');
        }
        // Relay acceptance, never a read or delivery receipt. Persist outside source DB transaction.
        $this->accepted = true;
    }
}

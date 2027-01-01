<?php

namespace App\Services\Account;

use App\Enums\Mail\MailDeliverySource;
use App\Models\User;
use App\Notifications\AccountEmailChanged;
use App\Notifications\VerifyPendingEmailChange;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use App\Services\Auth\VerificationLink;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\TransactionalMail;
use App\Services\Settings\RuntimeSettings;
use App\Services\Settings\UsernamePolicy;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;

final class PendingEmailChange
{
    public function __construct(private readonly PortalSession $portal, private readonly DatabaseSessions $sessions, private readonly VerificationLink $links, private readonly ProfileCover $covers, private readonly ProfileAvatar $avatars) {}

    /**
     * @param  array{template:string,image:?string,expected_revision:?string}|null  $cover
     * @param  array{image:?string,expected_revision:?string}|null  $avatar
     */
    public function update(Request $request, User $user, string $name, string $username, string $email, ?array $cover = null, ?array $avatar = null): void
    {
        DB::transaction(function () use ($request, $user, $name, $username, $email, $cover, $avatar): void {
            AccessMutationLock::acquire();
            $locked = $this->lockUser($request, $user);
            app(RuntimeSettings::class)->revision('authentication', true);
            app(RuntimeSettings::class)->revision('application', true);
            if ($username !== $locked->username) {
                app(UsernamePolicy::class)->validate($username);
            }
            if ($cover !== null && $this->covers->apply($locked, $cover)) {
                $locked->forceFill(['profile_updated_at' => now()])->save();
            }
            if ($avatar !== null && $this->avatars->apply($locked, $avatar)) {
                $locked->forceFill(['profile_updated_at' => now()])->save();
            }
            if ($locked->name !== $name || $locked->username !== $username) {
                try {
                    $locked->forceFill(['name' => $name, 'username' => $username, 'profile_updated_at' => now()])->save();
                } catch (UniqueConstraintViolationException) {
                    throw ValidationException::withMessages(['username' => ['The username has already been taken.']]);
                }
            }
            if ($email !== $locked->email) {
                $this->ensureAvailable($locked, $email);
                if ($locked->pending_email !== $email || $locked->pendingEmailExpiry()?->isPast() !== false) {
                    $this->issue($locked, $email);
                }
            }
            $user->refresh();
        });
    }

    public function resend(Request $request, User $user): void
    {
        DB::transaction(function () use ($request, $user): void {
            $locked = $this->lockUser($request, $user);
            abort_unless(is_string($locked->pending_email), 409, 'No email change is pending.');
            $this->ensureAvailable($locked, $locked->pending_email);
            $this->issue($locked, $locked->pending_email);
            $user->refresh();
        });
    }

    public function cancel(Request $request, User $user): void
    {
        DB::transaction(function () use ($request, $user): void {
            $locked = $this->lockUser($request, $user);
            abort_unless($locked->pending_email !== null, 409, 'No email change is pending.');
            $locked->forceFill(self::clearFields())->save();
            $user->refresh();
        });
    }

    public function verify(Request $request, User $user, string $id, string $hash): void
    {
        abort_unless((string) $user->getKey() === $id, 403);
        try {
            DB::transaction(function () use ($request, $user, $hash): void {
                $locked = $this->lockUser($request, $user);
                abort_unless(is_string($locked->pending_email) && is_string($locked->pending_email_nonce)
                    && $locked->pendingEmailExpiry()?->isFuture() && hash_equals($this->hash($locked), $hash), 403, 'Invalid or expired email verification.');
                $this->ensureAvailable($locked, $locked->pending_email);
                $this->ensureQueue();
                $previous = $locked->email;
                $broker = Password::broker();
                abort_unless($broker instanceof PasswordBroker, 503, 'Password recovery service is unavailable.');
                $broker->deleteToken($locked);
                $this->sessions->revoke($locked, $request->session()->getId());
                $locked->forceFill([
                    'email' => $locked->pending_email,
                    'email_verified_at' => now(),
                    'profile_updated_at' => now(),
                    ...self::clearFields(),
                ])->save();
                $broker->deleteToken($locked);
                $intent = app(MailDeliveryLedger::class)->queue(MailDeliverySource::ChangedEmail, [
                    ['kind' => 'to', 'address' => $previous],
                ], accountId: (string) $locked->getKey(), requestedAt: now());
                Notification::route('mail', $previous)->notify(new AccountEmailChanged((string) $locked->getKey(), $intent));
                $user->refresh();
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['email' => ['The email has already been taken.']]);
        }
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user);
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);
    }

    private function lockUser(Request $request, User $user): User
    {
        $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
        $user->refresh();
        abort_unless($this->portal->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 401);
        abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true), 403);

        return $locked;
    }

    private function ensureAvailable(User $user, string $email): void
    {
        if (User::where('email', $email)->whereKeyNot($user->getKey())->exists()) {
            throw ValidationException::withMessages(['email' => ['The email has already been taken.']]);
        }
    }

    private function issue(User $user, string $email): void
    {
        $this->ensureQueue();
        $expiry = now()->addMinutes((int) config('portal.pending_email_timeout_minutes', 60));
        $user->forceFill([
            'pending_email' => $email,
            'pending_email_nonce' => bin2hex(random_bytes(32)),
            'pending_email_expires_at' => $expiry,
        ])->save();
        $path = URL::temporarySignedRoute('api.v1.account.email.verify', $expiry, [
            'id' => $user->getKey(),
            'hash' => $this->hash($user),
        ], absolute: false);
        $url = $this->links->publicOrigin().$path;
        $intent = app(MailDeliveryLedger::class)->queue(MailDeliverySource::PendingEmail, [
            ['kind' => 'to', 'address' => $email],
        ], accountId: (string) $user->getKey(), requestedAt: now());
        Notification::route('mail', $email)->notify(new VerifyPendingEmailChange($url, (string) $user->getKey(), (int) config('portal.pending_email_timeout_minutes', 60), $intent, $this->hash($user)));
    }

    private function hash(User $user): string
    {
        return hash_hmac('sha256', $user->getKey().'|'.$user->pending_email.'|'.$user->pending_email_nonce, (string) config('app.key'));
    }

    private function ensureQueue(): void
    {
        app(TransactionalMail::class)->ensureAvailable();
    }

    /** @return array{pending_email:null,pending_email_nonce:null,pending_email_expires_at:null} */
    public static function clearFields(): array
    {
        return ['pending_email' => null, 'pending_email_nonce' => null, 'pending_email_expires_at' => null];
    }
}

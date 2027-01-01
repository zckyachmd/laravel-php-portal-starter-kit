<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Fortify\Fortify;
use Laravel\Fortify\RecoveryCode;

final class RecoveryCodeRotation
{
    private const CODE_COUNT = 8;

    private const LIFETIME_MINUTES = 5;

    public function __construct(private readonly PortalSession $portal, private readonly DatabaseSessions $sessions) {}

    /**
     * The caller holds the user row lock and has verified recent proof.
     * The existing active recovery set is not modified.
     *
     * @return array{candidate_id: string, codes: list<string>, expires_at: string}
     */
    public function stage(Request $request, User $user): array
    {
        $this->requireActiveSession($request, $user);
        // Recheck proof under the account lock; middleware may have run before a wait.
        $provedAt = $request->session()->get('auth.password_confirmed_at');
        $now = now();
        $proofTimeout = (int) config('auth.password_timeout', 300);
        abort_unless(is_int($provedAt) && $provedAt <= $now->timestamp
            && $provedAt + $proofTimeout > $now->timestamp, 423, 'Password confirmation required.');
        $codes = [];
        while (count($codes) < self::CODE_COUNT) {
            $code = RecoveryCode::generate();
            if (! in_array($code, $codes, true)) {
                $codes[] = $code;
            }
        }
        $id = (string) Str::uuid();
        $expires = $now->copy()->setTimestamp(min($now->copy()->addMinutes(self::LIFETIME_MINUTES)->timestamp, $provedAt + $proofTimeout));
        DB::table('pending_recovery_rotations')->updateOrInsert(['user_id' => $user->getKey()], [
            'candidate_id' => $id,
            'session_digest' => $this->sessionDigest($user, $request->session()->getId()),
            'security_digest' => $this->securityDigest($user),
            'encrypted_codes' => Fortify::currentEncrypter()->encrypt(json_encode($codes, JSON_THROW_ON_ERROR)),
            'expires_at' => $expires,
        ]);

        return ['candidate_id' => $id, 'codes' => $codes, 'expires_at' => $expires->toISOString()];
    }

    /** The caller holds the user row lock. Only the exact live draft may activate. */
    public function finish(Request $request, User $user, string $id): void
    {
        $this->requireActiveSession($request, $user);
        $pending = DB::table('pending_recovery_rotations')
            ->where('user_id', $user->getKey())
            ->where('candidate_id', $id)
            ->where('session_digest', $this->sessionDigest($user, $request->session()->getId()))
            ->where('security_digest', $this->securityDigest($user))
            ->where('expires_at', '>', now())
            ->lockForUpdate()->first();
        abort_unless($pending !== null && is_string($pending->encrypted_codes) && is_string($pending->expires_at)
            && Carbon::parse($pending->expires_at)->isFuture(), 409, 'No active recovery-code replacement in this session.');
        try {
            $codes = json_decode(Fortify::currentEncrypter()->decrypt($pending->encrypted_codes), true, flags: JSON_THROW_ON_ERROR);
        } catch (DecryptException|\JsonException) {
            abort(409, 'The recovery-code replacement is no longer available.');
        }
        abort_unless(is_array($codes) && array_is_list($codes) && count($codes) === self::CODE_COUNT
            && count(array_filter($codes, fn (mixed $code): bool => is_string($code) && $code !== '')) === self::CODE_COUNT
            && count(array_unique($codes)) === self::CODE_COUNT, 409, 'The recovery-code replacement is no longer available.');
        $user->forceFill([
            'two_factor_recovery_codes' => $pending->encrypted_codes,
            'two_factor_recovery_code_total' => self::CODE_COUNT,
        ])->save();
        DB::table('pending_recovery_rotations')->where('user_id', $user->getKey())->where('candidate_id', $id)->delete();
    }

    /** A stale cancellation must never remove another session's newer draft. */
    public function cancel(Request $request, User $user, string $id): void
    {
        $this->requireActiveSession($request, $user);
        abort_unless(DB::table('pending_recovery_rotations')
            ->where('user_id', $user->getKey())
            ->where('candidate_id', $id)
            ->where('session_digest', $this->sessionDigest($user, $request->session()->getId()))
            ->delete() === 1, 409, 'No active recovery-code replacement in this session.');
    }

    public function forgetSession(User $user, string $sessionId): void
    {
        DB::table('pending_recovery_rotations')->where('user_id', $user->getKey())
            ->where('session_digest', $this->sessionDigest($user, $sessionId))->delete();
    }

    public function forgetUser(User $user): void
    {
        DB::table('pending_recovery_rotations')->where('user_id', $user->getKey())->delete();
    }

    public function pruneExpired(): int
    {
        return DB::table('pending_recovery_rotations')->where('expires_at', '<=', now())->delete();
    }

    private function requireActiveSession(Request $request, User $user): void
    {
        if (config('session.driver') === 'database') {
            abort_unless($this->sessions->activeFor($user)->where('id', $request->session()->getId())->exists(), 403);

            return;
        }
        abort_unless(app()->environment('testing'), 503, 'Account session management is unavailable.');
    }

    private function sessionDigest(User $user, string $sessionId): string
    {
        return hash_hmac('sha256', 'recovery-rotation|'.$user->getKey().'|'.$sessionId, (string) config('app.key'));
    }

    private function securityDigest(User $user): string
    {
        return hash_hmac('sha256', $this->portal->credentialFingerprint($user).'|'.(string) $user->two_factor_secret.'|'.(string) $user->getRawOriginal('two_factor_confirmed_at'), (string) config('app.key'));
    }
}

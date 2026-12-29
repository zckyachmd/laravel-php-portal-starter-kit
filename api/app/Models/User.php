<?php

namespace App\Models;

use App\Notifications\QueuedVerifyEmail;
use Carbon\CarbonInterface;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Str;
use Laravel\Fortify\Fortify;
use Laravel\Fortify\TwoFactorAuthenticatable;
use Laravel\Passkeys\Contracts\PasskeyUser;
use Laravel\Passkeys\PasskeyAuthenticatable;
use Spatie\Permission\Traits\HasRoles;

#[Fillable(['name', 'username', 'email', 'password'])]
#[Hidden(['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'two_factor_recovery_code_total', 'two_factor_enrollment_owner', 'two_factor_enrollment_verified_at', 'auth_security_version', 'passkey_factor_required', 'password_change_required', 'password_changed_at', 'pending_email_nonce', 'pending_email', 'pending_email_expires_at'])]
class User extends Authenticatable implements MustVerifyEmail, PasskeyUser
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasRoles, Notifiable, PasskeyAuthenticatable, TwoFactorAuthenticatable;

    public function isActive(): bool
    {
        return $this->deactivated_at === null;
    }

    public function recordSignIn(): bool
    {
        // Last sign-in records completed credential authentication, not presence.
        return self::query()->whereKey($this->getKey())->whereNull('deactivated_at')
            ->toBase()->update(['last_sign_in_at' => now()]) === 1;
    }

    public const USERNAME_PATTERN = '/\A[a-z0-9][a-z0-9._-]{2,31}\z/';

    /** @return HasOne<UserPreference, $this> */
    public function preferences(): HasOne
    {
        return $this->hasOne(UserPreference::class)->withDefault();
    }

    /** @return Attribute<string, string> */
    protected function username(): Attribute
    {
        return Attribute::set(fn (string $value): string => Str::lower($value));
    }

    /** @return Attribute<string, never> */
    protected function identifier(): Attribute
    {
        // Fortify uses its configured input name for the TOTP account label.
        return Attribute::get(fn (): string => $this->email);
    }

    /**
     * Fortify calls this after validating a recovery code. Consume it rather
     * than generating an undisclosed replacement. The challenge route holds
     * the account row lock while validation and consumption run.
     */
    public function replaceRecoveryCode(string $code): void
    {
        $codes = $this->recoveryCodes();
        $remaining = array_values(array_filter($codes, fn (string $stored): bool => ! hash_equals($stored, $code)));
        abort_if(count($remaining) === count($codes), 422, 'The recovery code is invalid.');

        $this->forceFill([
            'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt(json_encode($remaining, JSON_THROW_ON_ERROR)),
            'two_factor_recovery_code_total' => $this->two_factor_recovery_code_total ?? count($codes),
        ])->save();
    }

    public function recordRecoveryCodeSet(): void
    {
        $this->forceFill(['two_factor_recovery_code_total' => count($this->recoveryCodes())])->save();
    }

    /** @return array{remaining: int, total: int} */
    public function recoveryCodeCounts(): array
    {
        $remaining = count($this->recoveryCodes());

        return [
            'remaining' => $remaining,
            'total' => $this->two_factor_recovery_code_total ?? $remaining,
        ];
    }

    public function pendingEmailExpiry(): ?CarbonInterface
    {
        $expiry = $this->getAttribute('pending_email_expires_at');

        return $expiry instanceof CarbonInterface ? $expiry : null;
    }

    public function profileUpdatedAt(): ?CarbonInterface
    {
        $updated = $this->getAttribute('profile_updated_at');

        return $updated instanceof CarbonInterface ? $updated : null;
    }

    public function sendEmailVerificationNotification(): void
    {
        $this->notify(new QueuedVerifyEmail);
    }

    public function passwordChangedAt(): ?CarbonInterface
    {
        $changedAt = $this->getAttribute('password_changed_at');

        return $changedAt instanceof CarbonInterface ? $changedAt : null;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'pending_email_expires_at' => 'datetime',
            'profile_updated_at' => 'datetime',
            'two_factor_confirmed_at' => 'datetime',
            'two_factor_enrollment_verified_at' => 'datetime',
            'two_factor_recovery_code_total' => 'integer',
            'password' => 'hashed',
            'password_change_required' => 'boolean',
            'password_changed_at' => 'datetime',
            'auth_security_version' => 'integer',
            'passkey_factor_required' => 'boolean',
            'deactivated_at' => 'datetime',
            'last_sign_in_at' => 'datetime',
            'access_revision' => 'integer',
        ];
    }
}

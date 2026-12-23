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
use Laravel\Fortify\TwoFactorAuthenticatable;
use Laravel\Passkeys\Contracts\PasskeyUser;
use Laravel\Passkeys\PasskeyAuthenticatable;
use Spatie\Permission\Traits\HasRoles;

#[Fillable(['name', 'username', 'email', 'password'])]
#[Hidden(['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'auth_security_version', 'pending_email_nonce', 'pending_email', 'pending_email_expires_at'])]
class User extends Authenticatable implements MustVerifyEmail, PasskeyUser
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasRoles, Notifiable, PasskeyAuthenticatable, TwoFactorAuthenticatable;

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
            'password' => 'hashed',
            'auth_security_version' => 'integer',
        ];
    }
}

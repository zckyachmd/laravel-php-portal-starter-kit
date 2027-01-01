<?php

namespace App\Actions\Account;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Account\PendingEmailChange;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PasswordLifecycle;
use App\Services\Auth\PasswordRules;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use App\Services\Notifications\AccountNoticeRecorder;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Events\PasswordUpdatedViaController;

final class ChangeAccountPassword
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly DatabaseSessions $sessions,
        private readonly RuntimeSettings $settings,
        private readonly RecoveryCodeRotation $rotation,
        private readonly AccountNoticeRecorder $notices,
    ) {}

    /** @param list<string> $expectedStates */
    public function execute(Request $request, User $user, array $expectedStates, string $currentPassword, string $password): void
    {
        DB::transaction(function () use ($request, $user, $currentPassword, $password, $expectedStates): void {
            AccessMutationLock::acquire();
            $locked = $this->portal->lockAuthorizedUser($request, $user, $expectedStates);
            $this->settings->revision('authentication', true);
            $request->validate(['password' => PasswordRules::newPassword()]);
            if (! Hash::check($currentPassword, $locked->getAuthPassword())) {
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
            $this->sessions->revoke($locked, $request->session()->getId());
            $broker = Password::broker();
            abort_unless($broker instanceof PasswordBroker, 503, 'Password recovery service is unavailable.');
            $broker->deleteToken($locked);
            $this->rotation->forgetUser($locked);
            $locked->forceFill(['password' => $password, 'remember_token' => Str::random(60), ...PendingEmailChange::clearFields(), ...PasswordLifecycle::changedFields()])->save();
            $this->notices->record($locked, AccountNoticeType::PasswordChanged);
            $user->refresh();
        });
        event(new PasswordUpdatedViaController($user));
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user);
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);
    }
}

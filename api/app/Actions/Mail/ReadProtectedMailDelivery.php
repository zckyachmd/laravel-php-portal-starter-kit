<?php

namespace App\Actions\Mail;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Mail\MailDeliveryMonitor;
use App\Services\Mail\MailDeliveryMonitorAccess;
use App\Services\Mail\MailDeliveryPermissionCatalog as Permission;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

final class ReadProtectedMailDelivery
{
    public function __construct(private readonly MailDeliveryMonitorAccess $access, private readonly MailDeliveryMonitor $monitor) {}

    public function preview(Request $request, string $delivery): array
    {
        return DB::transaction(function () use ($request, $delivery): array {
            AccessMutationLock::acquire();
            $actor = $this->access->actor($request, Permission::DETAIL);

            return $this->monitor->preview($actor, $delivery);
        });
    }

    public function bcc(Request $request, string $delivery, #[\SensitiveParameter] string $password, int $page, ?string $search): array
    {
        return DB::transaction(function () use ($request, $delivery, $password, $page, $search): array {
            AccessMutationLock::acquire();
            $actor = $this->confirmReadPassword($request, Permission::BCC, $password);
            $result = $this->monitor->recipients($delivery, 'bcc', $page, $search);
            $this->monitor->audit($actor, $delivery, 'bcc_viewed', 'Reviewed private BCC recipients');

            return $result;
        });
    }

    public function reveal(Request $request, string $delivery, string $recipient, #[\SensitiveParameter] string $password): array
    {
        return DB::transaction(function () use ($request, $delivery, $recipient, $password): array {
            AccessMutationLock::acquire();
            $actor = $this->confirmReadPassword($request, Permission::REVEAL, $password);

            return ['address' => $this->monitor->reveal($actor, $delivery, $recipient, 'Reviewed recipient address')];
        });
    }

    private function confirmReadPassword(Request $request, string $permission, #[\SensitiveParameter] string $password): User
    {
        $actor = $this->access->actor($request, $permission);
        $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
        abort_unless(app(PortalSession::class)->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 401);
        abort_unless(filled($locked->getAuthPassword()), 403, 'Password confirmation is unavailable.');
        if (! Hash::check($password, $locked->getAuthPassword())) {
            throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
        }

        return $locked;
    }
}

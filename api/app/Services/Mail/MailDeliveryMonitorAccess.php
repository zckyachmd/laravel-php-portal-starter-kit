<?php

namespace App\Services\Mail;

use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Auth\PortalSession;
use Illuminate\Http\Request;

final class MailDeliveryMonitorAccess
{
    public function configured(): bool
    {
        // Configuration capability, not a network probe. Temporary transport failures keep history accessible.
        return app(TransactionalMail::class)->available(allowTestTransport: false);
    }

    public function permits(User $actor, string $key): bool
    {
        $definition = MailDeliveryPermissionCatalog::registered()[$key] ?? null;

        return $definition !== null && AppAdminInvariant::eligibleAccountsWithPermissions([
            PortalSession::ENTRY_PERMISSION, $key, ...$definition['requires'],
        ])->where('users.id', $actor->getKey())->exists();
    }

    public function actor(Request $request, string $key): User
    {
        $portal = app(PortalSession::class);
        abort_unless($this->configured(), 404);
        abort_unless($portal->state($request) === 'authenticated', 403);
        $actor = $portal->user();
        abort_unless($actor instanceof User && $this->permits($actor, $key), 403);

        return $actor;
    }
}

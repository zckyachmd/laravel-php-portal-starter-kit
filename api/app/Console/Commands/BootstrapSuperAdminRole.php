<?php

namespace App\Console\Commands;

use App\Services\Access\ProtectedAdministrator;
use App\Support\CanonicalUserId;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class BootstrapSuperAdminRole extends Command
{
    protected $signature = 'roles:bootstrap-super-admin {role : Exact existing web role ID} {user : Exact eligible assigned user ID}';

    protected $description = 'Explicitly designate or reconcile the existing single-member protected application administrator role.';

    public function handle(ProtectedAdministrator $administrator): int
    {
        $roleId = (string) $this->argument('role');
        $userId = (string) $this->argument('user');
        if (! CanonicalUserId::valid($userId)) {
            $this->error('An exact account UUIDv7 is required.');

            return self::FAILURE;
        }
        foreach ([$roleId] as $id) {
            if (preg_match('/\A[1-9][0-9]{0,18}\z/', $id) !== 1 || (string) (int) $id !== $id) {
                $this->error('An exact numeric role identifier is required.');

                return self::FAILURE;
            }
        }
        if (! $this->input->isInteractive() || ! $this->confirm('Designate or reconcile ONLY the specified existing verified account and its single-member web role with the code-owned administrator capabilities?')) {
            $this->warn('No access changes were made.');

            return self::FAILURE;
        }

        try {
            $changed = DB::transaction(fn (): bool => $administrator->designate($roleId, $userId));
        } catch (RuntimeException $error) {
            $this->error('Protected role designation was not applied. Review the exact account, role, and installation policy.');

            return self::FAILURE;
        }
        $this->info($changed ? 'The exact protected role was reconciled.' : 'The exact protected role was already current.');

        return self::SUCCESS;
    }
}

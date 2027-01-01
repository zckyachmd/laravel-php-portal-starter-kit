<?php

namespace App\Http\Requests\Api\V1;

final class RecoverUserSecurityRequest extends UserAdministrationWriteRequest
{
    protected function permission(): string
    {
        return 'users.security.recover';
    }

    protected function assertRequestShape(): void
    {
        abort_unless($this->isJson() && $this->query->count() === 0, 422);
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'reason' => ['required', 'string', 'max:500'],
            'current_password' => ['required', 'string', 'regex:/\\A[^\\x00]{1,72}\\z/'],
        ];
    }
}

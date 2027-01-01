<?php

namespace App\Http\Requests\Api\V1;

final class UpdateUserStatusRequest extends UserAdministrationWriteRequest
{
    protected function permission(): string
    {
        return 'users.manage';
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'active' => ['required', 'boolean:strict'],
            'reason' => ['required', 'string', 'max:500'],
        ];
    }
}

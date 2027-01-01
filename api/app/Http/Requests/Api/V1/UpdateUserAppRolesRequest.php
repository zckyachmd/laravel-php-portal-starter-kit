<?php

namespace App\Http\Requests\Api\V1;

final class UpdateUserAppRolesRequest extends UserAdministrationWriteRequest
{
    protected function permission(): string
    {
        return 'users.assign';
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'role_ids' => ['present', 'array', 'list', 'max:100'],
            'role_ids.*' => ['required', 'string', 'distinct:strict', 'regex:/\A[1-9][0-9]{0,18}\z/'],
        ];
    }
}

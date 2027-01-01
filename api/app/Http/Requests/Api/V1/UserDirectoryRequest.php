<?php

namespace App\Http\Requests\Api\V1;

use App\Models\User;
use App\Queries\Users\UserDirectoryQuery;
use App\Services\Access\UserAdministrationAccess;
use Illuminate\Foundation\Http\FormRequest;

final class UserDirectoryRequest extends FormRequest
{
    private User $authorizedActor;

    public function authorize(UserAdministrationAccess $access): bool
    {
        $this->authorizedActor = $access->actor($this);

        return true;
    }

    public function actor(): User
    {
        return $this->authorizedActor;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            ...UserDirectoryQuery::filterRules(),
            'role_q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000000'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }
}

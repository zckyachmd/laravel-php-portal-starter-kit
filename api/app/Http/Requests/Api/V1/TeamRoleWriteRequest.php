<?php

namespace App\Http\Requests\Api\V1;

use App\Services\Teams\TeamAccess;
use Illuminate\Foundation\Http\FormRequest;

final class TeamRoleWriteRequest extends FormRequest
{
    public function authorize(TeamAccess $access): bool
    {
        $access->actor($this);

        // Team capability is checked after validation and again inside the mutation lock.
        return true;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'name' => ['required', 'string', 'max:120', 'regex:/\S/u'],
            'description' => ['present', 'nullable', 'string', 'max:500'],
            'permissions' => ['present', 'array', 'list', 'max:20'],
            'permissions.*' => ['required', 'string', 'max:120', 'distinct:strict'],
        ];
    }

    /** @return array<string,mixed> */
    public function validationData(): array
    {
        $input = parent::validationData();
        $allowed = array_filter(array_keys($this->rules()), fn ($key) => ! str_contains($key, '.'));
        abort_if(array_diff(array_keys($input), $allowed) !== [], 422);

        return $input;
    }
}

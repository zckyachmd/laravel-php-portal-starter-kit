<?php

namespace App\Http\Requests\Api\V1;

use App\Services\Teams\TeamAccess;
use Illuminate\Foundation\Http\FormRequest;

final class TeamRoleStateRequest extends FormRequest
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
            'reason' => ['required', 'string', 'max:500', 'regex:/\S/u'],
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

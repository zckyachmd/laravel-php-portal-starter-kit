<?php

namespace App\Http\Requests\Api\V1;

use App\Services\Modules\LucideIcons;
use App\Services\Teams\TeamAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\In;

final class UpdateTeamRequest extends FormRequest
{
    public function authorize(TeamAccess $access): bool
    {
        $access->actor($this);

        // The existing mutation boundary checks team-specific capability after
        // validation and again under the lock. Do not move either check here.
        return true;
    }

    /** @return array<string,list<string|In>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'name' => ['required', 'string', 'max:120', 'regex:/\S/u'],
            'description' => ['present', 'nullable', 'string', 'max:500'],
            'icon' => ['sometimes', 'nullable', 'string', 'max:100', Rule::in(LucideIcons::KEYS)],
            'access_requests_open' => ['sometimes', 'boolean:strict'],
        ];
    }

    /** @return array<string,mixed> */
    public function validationData(): array
    {
        $input = parent::validationData();
        abort_if(array_diff(array_keys($input), array_keys($this->rules())) !== [], 422);

        return $input;
    }
}

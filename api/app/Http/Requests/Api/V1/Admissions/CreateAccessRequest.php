<?php

namespace App\Http\Requests\Api\V1\Admissions;

use Illuminate\Foundation\Http\FormRequest;

final class CreateAccessRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'team_id' => ['nullable', 'uuid'], 'reason' => ['nullable', 'string', 'max:500'],
        ];
    }
}

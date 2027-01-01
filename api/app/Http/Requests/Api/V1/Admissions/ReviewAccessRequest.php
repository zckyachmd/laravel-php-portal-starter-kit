<?php

namespace App\Http\Requests\Api\V1\Admissions;

use Illuminate\Foundation\Http\FormRequest;

final class ReviewAccessRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'decision' => ['required', 'in:approve,reject'],
            'role_id' => ['required_if:decision,approve', 'prohibited_if:decision,reject', 'nullable', 'string', 'max:40'],
            'role_version' => ['required_if:decision,approve', 'prohibited_if:decision,reject', 'nullable', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'reason' => ['required_if:decision,reject', 'nullable', 'string', 'max:500'],
        ];
    }
}

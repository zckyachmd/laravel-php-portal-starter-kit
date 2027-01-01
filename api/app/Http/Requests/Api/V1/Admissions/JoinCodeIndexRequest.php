<?php

namespace App\Http\Requests\Api\V1\Admissions;

use Illuminate\Foundation\Http\FormRequest;

final class JoinCodeIndexRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return ['search' => ['sometimes', 'nullable', 'string', 'max:100'], 'state' => ['sometimes', 'in:all,active,exhausted,expired,revoked,invalidated'], 'sort' => ['sometimes', 'in:name,expires'], 'direction' => ['sometimes', 'in:asc,desc'], 'page' => ['sometimes', 'integer', 'min:1', 'max:100000']];
    }
}

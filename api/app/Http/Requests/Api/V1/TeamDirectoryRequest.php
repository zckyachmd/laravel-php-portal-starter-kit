<?php

namespace App\Http\Requests\Api\V1;

use App\Services\Teams\TeamAccess;
use Illuminate\Foundation\Http\FormRequest;

final class TeamDirectoryRequest extends FormRequest
{
    public function authorize(TeamAccess $access): bool
    {
        $actor = $access->actor($this);
        abort_unless($access->global($actor), 403);

        return true;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'status' => ['sometimes', 'in:active,archived,all'],
            'sort' => ['sometimes', 'in:name,members,effective_admins,created'],
            'direction' => ['sometimes', 'in:asc,desc'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ];
    }
}

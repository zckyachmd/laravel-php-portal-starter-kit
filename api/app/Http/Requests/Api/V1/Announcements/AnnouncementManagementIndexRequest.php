<?php

namespace App\Http\Requests\Api\V1\Announcements;

use Illuminate\Foundation\Http\FormRequest;

final class AnnouncementManagementIndexRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'], 'page_size' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'search' => ['sometimes', 'string', 'max:120'], 'status' => ['sometimes', 'in:all,draft,scheduled,schedule_failed,published,expired,archived'], 'audience' => ['sometimes', 'in:all,global,teams'],
        ];
    }
}

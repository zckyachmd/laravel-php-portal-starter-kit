<?php

namespace App\Http\Requests\Api\V1\Announcements;

use Illuminate\Foundation\Http\FormRequest;

final class AnnouncementIndexRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return ['limit' => ['sometimes', 'integer', 'min:1', 'max:50'], 'search' => ['sometimes', 'string', 'max:120'], 'audience' => ['sometimes', 'in:all,global,teams'], 'unread' => ['sometimes', 'boolean']];
    }
}

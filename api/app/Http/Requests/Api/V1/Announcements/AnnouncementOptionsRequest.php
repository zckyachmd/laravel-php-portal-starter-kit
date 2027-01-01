<?php

namespace App\Http\Requests\Api\V1\Announcements;

use Illuminate\Foundation\Http\FormRequest;

final class AnnouncementOptionsRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return ['search' => ['sometimes', 'string', 'max:120'], 'page' => ['sometimes', 'integer', 'min:1', 'max:1000'], 'selected' => ['sometimes', 'string', 'max:1849']];
    }
}

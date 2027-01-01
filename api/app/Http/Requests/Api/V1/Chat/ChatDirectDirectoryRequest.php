<?php

namespace App\Http\Requests\Api\V1\Chat;

final class ChatDirectDirectoryRequest extends ChatScopedRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        $recipients = $this->routeIs('*.direct.recipients');
        $this->exact($recipients ? ['search', 'page'] : ['search', 'page', 'focus']);

        return [
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:400'],
            ...($recipients ? [] : ['focus' => ['sometimes', 'required', 'uuid']]),
        ];
    }
}

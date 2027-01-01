<?php

namespace App\Http\Requests\Api\V1\Chat;

use App\Queries\Chat\ChatDirectHistoryStore;

final class ChatHistoryRequest extends ChatScopedRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        $space = $this->route('space') !== null;
        $this->exact([...($space ? ['kind'] : []), 'epoch', 'limit', 'cursor']);

        return [
            ...($space ? ['kind' => ['required', 'in:channel,private_group']] : []),
            'epoch' => ['required', 'integer', 'min:1', 'max:9007199254740990'],
            'limit' => ['sometimes', 'integer', 'min:1', 'max:'.($space ? 25 : ChatDirectHistoryStore::MAX_PAGE_SIZE)],
            'cursor' => ['sometimes', 'required', 'string', 'max:2048'],
        ];
    }
}

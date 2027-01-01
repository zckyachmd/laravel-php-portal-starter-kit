<?php

namespace App\Http\Requests\Api\V1\Chat;

final class ChatMessageSendRequest extends ChatScopedRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        $space = $this->route('space') !== null;
        $this->exact([...($space ? ['kind'] : []), 'epoch', 'operation_id', 'body']);

        return [
            ...($space ? ['kind' => ['required', 'in:channel,private_group']] : []),
            'epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'operation_id' => $space ? ['required', 'uuid'] : ['required', 'string', 'uuid'],
            'body' => ['required', 'string', 'max:8000'],
        ];
    }
}

<?php

namespace App\Http\Requests\Api\V1\Chat;

final class ChatMarkReadRequest extends ChatScopedRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        $space = $this->route('space') !== null;
        $this->exact([...($space ? ['kind'] : []), 'epoch', 'message_id', 'sequence']);

        return [
            ...($space ? ['kind' => ['required', 'in:channel,private_group']] : []),
            'epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'message_id' => ['required', 'uuid'],
            'sequence' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ];
    }
}

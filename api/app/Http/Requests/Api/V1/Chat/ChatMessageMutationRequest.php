<?php

namespace App\Http\Requests\Api\V1\Chat;

final class ChatMessageMutationRequest extends ChatScopedRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        $space = $this->route('space') !== null;
        $edit = $this->isMethod('PATCH');
        $this->exact([...($space ? ['kind'] : []), 'epoch', 'version', 'operation_id', ...($edit ? ['body'] : [])]);

        return [
            ...($space ? ['kind' => ['required', 'in:channel,private_group']] : []),
            'epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740989'],
            'operation_id' => $space ? ['required', 'uuid'] : ['required', 'string', 'uuid'],
            ...($edit ? ['body' => ['required', 'string', 'max:8000']] : []),
        ];
    }
}

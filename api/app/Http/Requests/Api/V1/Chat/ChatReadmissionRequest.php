<?php

namespace App\Http\Requests\Api\V1\Chat;

final class ChatReadmissionRequest extends ChatScopedRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        $this->exact(['epoch', 'confirmed']);

        return ['epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'], 'confirmed' => ['required', 'accepted']];
    }
}

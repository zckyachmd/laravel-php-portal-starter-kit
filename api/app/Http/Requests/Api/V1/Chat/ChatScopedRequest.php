<?php

namespace App\Http\Requests\Api\V1\Chat;

use App\Services\Chat\ChatRequestScope;
use App\Support\Chat\ChatScope;
use Illuminate\Foundation\Http\FormRequest;

abstract class ChatScopedRequest extends FormRequest
{
    private ChatScope $authorizedScope;

    public function authorize(ChatRequestScope $scope): bool
    {
        $team = $this->route('team');
        $this->authorizedScope = $this->route('space') !== null
            ? $scope->workspace((string) $team)
            : $scope->direct($team === null ? null : (string) $team);

        return true;
    }

    public function scope(): ChatScope
    {
        return $this->authorizedScope;
    }

    /** @param list<string> $fields */
    protected function exact(array $fields): void
    {
        abort_if(array_diff(array_keys($this->all()), $fields) !== [], 422);
    }
}

<?php

namespace App\Http\Requests\Api\V1\Announcements;

use App\Enums\Announcements\AnnouncementScope;
use App\Support\Announcements\AnnouncementDraft;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

final class AnnouncementDraftRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'policy_version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'], 'scope_kind' => ['required', 'in:global,teams'],
            'team_ids' => ['present', 'array', 'list', 'max:50'], 'team_ids.*' => ['string', 'uuid', 'distinct'],
            'title' => ['required', 'string', 'max:120'], 'body_markdown' => ['required', 'string', 'max:12000'],
            'expiry_days' => ['required', 'integer:strict', 'min:1', 'max:365'], 'pinned' => ['required', 'boolean:strict'],
            'pinned_until' => ['sometimes', 'nullable', 'string', 'max:25'], 'notify_recipients' => ['sometimes', 'boolean:strict'], 'notify_email' => ['sometimes', 'boolean:strict'],
            'expires_at' => ['prohibited'], 'status' => ['prohibited'], 'publish_generation' => ['prohibited'],
            ...($this->route('id') !== null ? ['revision' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']] : []),
        ];
    }

    public function draft(): AnnouncementDraft
    {
        $data = $this->validated();
        try {
            return new AnnouncementDraft($data['title'], $data['body_markdown'], AnnouncementScope::from($data['scope_kind']), $data['team_ids'], $data['expiry_days'], $data['pinned'], $data['pinned_until'] ?? null, array_key_exists('pinned_until', $data), $data['notify_recipients'] ?? null, $data['notify_email'] ?? null);
        } catch (InvalidArgumentException) {
            throw ValidationException::withMessages(['announcement' => 'Invalid announcement text, scope or expiry.']);
        }
    }
}

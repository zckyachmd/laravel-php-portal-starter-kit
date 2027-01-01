<?php

namespace App\Http\Requests\Api\V1\Mail;

use App\Enums\Mail\MailDeliverySource;
use App\Models\User;
use App\Services\Mail\MailDeliveryMonitorAccess;
use App\Services\Mail\MailDeliveryPermissionCatalog as Permission;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class MailDeliveryIndexRequest extends FormRequest
{
    private User $authorizedActor;

    public function authorize(MailDeliveryMonitorAccess $access): bool
    {
        $this->authorizedActor = $access->actor($this, Permission::VIEW);

        return true;
    }

    public function actor(): User
    {
        return $this->authorizedActor;
    }

    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'source' => ['sometimes', Rule::enum(MailDeliverySource::class)],
            'state' => ['sometimes', Rule::in(['queued', 'processing', 'accepted', 'failed', 'uncertain', 'skipped'])],
            'from' => ['sometimes', 'date_format:Y-m-d'], 'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
            'sort' => ['sometimes', Rule::in(['newest', 'oldest'])],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
            'per_page' => ['sometimes', 'integer', Rule::in([5, 10, 20, 25, 50])],
        ];
    }
}

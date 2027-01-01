<?php

namespace App\Http\Requests\Api\V1\Mail;

use App\Services\Mail\MailDeliveryMonitorAccess;
use App\Services\Mail\MailDeliveryPermissionCatalog as Permission;
use Illuminate\Foundation\Http\FormRequest;

final class MailDeliveryRecipientsRequest extends FormRequest
{
    public function authorize(MailDeliveryMonitorAccess $access): bool
    {
        $access->actor($this, Permission::DETAIL);
        abort_unless(in_array($this->route('kind'), ['to', 'cc'], true), 404);

        return true;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return ['page' => ['sometimes', 'integer', 'min:1', 'max:10'], 'search' => ['sometimes', 'nullable', 'string', 'max:50']];
    }
}

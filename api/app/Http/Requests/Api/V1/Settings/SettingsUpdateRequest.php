<?php

namespace App\Http\Requests\Api\V1\Settings;

use App\Enums\Settings\SettingsArea;
use App\Models\User;
use App\Services\Settings\SettingsMutation;
use Illuminate\Foundation\Http\FormRequest;

abstract class SettingsUpdateRequest extends FormRequest
{
    private User $authorizedActor;

    abstract protected function area(): SettingsArea;

    public function authorize(SettingsMutation $mutation): bool
    {
        $this->authorizedActor = $mutation->authorize($this, $this->area(), manage: true);

        return true;
    }

    public function actor(): User
    {
        return $this->authorizedActor;
    }
}

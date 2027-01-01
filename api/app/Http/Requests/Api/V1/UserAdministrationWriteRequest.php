<?php

namespace App\Http\Requests\Api\V1;

use App\Models\User;
use App\Services\Access\UserAdministrationAccess;
use App\Support\CanonicalUserId;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

abstract class UserAdministrationWriteRequest extends FormRequest
{
    private User $actor;

    private string $targetId;

    final public function authorize(UserAdministrationAccess $access): bool
    {
        $this->actor = $access->actor($this, $this->permission());
        $this->targetId = CanonicalUserId::parse((string) $this->route('user'));
        $this->assertRequestShape();

        return true;
    }

    final public function actor(): User
    {
        return $this->actor;
    }

    final public function targetId(): string
    {
        return $this->targetId;
    }

    abstract protected function permission(): string;

    protected function assertRequestShape(): void {}

    /** @return array<string,list<string>> */
    abstract public function rules(): array;

    /** @return array<string,mixed> */
    final public function validationData(): array
    {
        $input = parent::validationData();
        $allowed = array_filter(array_keys($this->rules()), fn (string $key): bool => ! str_contains($key, '.'));
        if (array_diff(array_keys($input), $allowed) !== []) {
            throw ValidationException::withMessages(['request' => ['Only this account action can be submitted.']]);
        }

        return $input;
    }
}

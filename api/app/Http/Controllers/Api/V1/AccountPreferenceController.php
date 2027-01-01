<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\User;
use App\Services\Account\AccountPreferences;
use App\Services\Auth\PortalSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class AccountPreferenceController
{
    public function __construct(private readonly PortalSession $portal, private readonly AccountPreferences $preferences) {}

    public function show(): JsonResponse
    {
        return response()->json($this->preferences->effective($this->user()));
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'locale' => ['required', Rule::in(['en', 'id'])],
            'timezone' => ['required', 'string', 'max:64', 'timezone:all'],
            'appearance' => ['required', Rule::in(['system', 'light', 'dark'])],
        ]);

        return response()->json($this->preferences->update($this->user(), $validated));
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}

<?php

namespace App\Http\Controllers\Api\V1;

use App\Services\Chat\ChatSettingsPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ChatSettingsController
{
    public function __construct(private readonly ChatSettingsPolicy $policy) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->policy->current($request));
    }

    public function review(Request $request): JsonResponse
    {
        [$version, $changes, , $spaces] = $this->validated($request, false);

        return response()->json(['token' => $this->policy->review($request, $version, $changes, $spaces), 'version' => $version, 'policy' => $changes, 'spaces_policy' => $spaces]);
    }

    public function commit(Request $request): JsonResponse
    {
        [$version, $changes, $token, $spaces] = $this->validated($request, true);

        return response()->json($this->policy->commit($request, $version, $changes, $token, $spaces));
    }

    /** @return array{0:int,1:array<string,mixed>,2:string,3:array<string,mixed>|null} */
    private function validated(Request $request, bool $commit): array
    {
        $fields = ['version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']];
        foreach (ChatSettingsPolicy::LIMITS as $key => [$min, $max]) {
            $fields['policy.'.$key] = ['required', 'integer:strict', 'min:'.$min, 'max:'.$max];
        }
        foreach (ChatSettingsPolicy::FLAGS as $key) {
            $fields['policy.'.$key] = ['required', 'boolean:strict'];
        }
        $fields['policy'] = ['required', 'array:'.implode(',', [...array_keys(ChatSettingsPolicy::LIMITS), ...ChatSettingsPolicy::FLAGS])];
        $fields['spaces_policy'] = ['sometimes', 'required', 'array:'.implode(',', [...array_keys(ChatSettingsPolicy::SPACE_LIMITS), ...ChatSettingsPolicy::SPACE_FLAGS])];
        foreach (ChatSettingsPolicy::SPACE_LIMITS as $key => [$min, $max]) {
            $fields['spaces_policy.'.$key] = ['required_with:spaces_policy', 'integer:strict', 'min:'.$min, 'max:'.$max];
        }
        foreach (ChatSettingsPolicy::SPACE_FLAGS as $key) {
            $fields['spaces_policy.'.$key] = ['required_with:spaces_policy', 'boolean:strict'];
        }
        if ($commit) {
            $fields['review_token'] = ['required', 'string', 'size:64'];
        }
        abort_if(array_diff(array_keys($request->all()), $commit ? ['version', 'policy', 'spaces_policy', 'review_token'] : ['version', 'policy', 'spaces_policy']) !== [], 422);
        $data = $request->validate($fields);
        $values = [];
        foreach ([...array_keys(ChatSettingsPolicy::LIMITS), ...ChatSettingsPolicy::FLAGS] as $key) {
            $values[$key] = $data['policy'][$key];
        }

        $spaces = null;
        if (isset($data['spaces_policy'])) {
            $spaces = [];
            foreach ([...array_keys(ChatSettingsPolicy::SPACE_LIMITS), ...ChatSettingsPolicy::SPACE_FLAGS] as $key) {
                $spaces[$key] = $data['spaces_policy'][$key];
            }
        }

        return [$data['version'], $values, $data['review_token'] ?? '', $spaces];
    }
}

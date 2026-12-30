<?php

namespace App\Http\Controllers\Api\V1;

use App\Chat\ChatSettingsPolicy;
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
        [$version, $changes] = $this->validated($request, false);

        return response()->json(['token' => $this->policy->review($request, $version, $changes), 'version' => $version, 'policy' => $changes]);
    }

    public function commit(Request $request): JsonResponse
    {
        [$version, $changes, $token] = $this->validated($request, true);

        return response()->json($this->policy->commit($request, $version, $changes, $token));
    }

    /** @return array{0:int,1:array<string,mixed>,2:string} */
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
        if ($commit) {
            $fields['review_token'] = ['required', 'string', 'size:64'];
        }
        abort_if(array_diff(array_keys($request->all()), $commit ? ['version', 'policy', 'review_token'] : ['version', 'policy']) !== [], 422);
        $data = $request->validate($fields);
        $values = [];
        foreach ([...array_keys(ChatSettingsPolicy::LIMITS), ...ChatSettingsPolicy::FLAGS] as $key) {
            $values[$key] = $data['policy'][$key];
        }

        return [$data['version'], $values, $data['review_token'] ?? ''];
    }
}

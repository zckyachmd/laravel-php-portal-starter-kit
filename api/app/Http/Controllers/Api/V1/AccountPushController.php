<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Notifications\Push\PushEndpoint;
use App\Services\Notifications\PushSubscriptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

final class AccountPushController
{
    public function __construct(private readonly PortalSession $portal, private readonly PushSubscriptions $subscriptions) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->subscriptions->status($this->user(), $request->session()->getId()));
    }

    public function store(Request $request): Response
    {
        $input = $request->validate(['account_id' => ['required', 'string', 'uuid:7'], 'endpoint' => ['required', 'string', 'max:2048'], 'keys' => ['required', 'array:p256dh,auth'], 'keys.p256dh' => ['required', 'string', 'max:90'], 'keys.auth' => ['required', 'string', 'max:25'], 'renew_access_revision' => ['sometimes', 'required', 'integer', 'min:0']]);
        $user = $this->user();
        abort_unless($input['account_id'] === (string) $user->getKey(), 409);
        if (! PushEndpoint::host($input['endpoint']) || ! PushEndpoint::key($input['keys']['p256dh'], 65, true) || ! PushEndpoint::key($input['keys']['auth'], 16)) {
            throw ValidationException::withMessages(['subscription' => ['This browser subscription is not supported.']]);
        }
        $renewRevision = $input['renew_access_revision'] ?? null;
        abort_unless($renewRevision === null || is_int($renewRevision), 422);
        $this->subscriptions->register($user, $request, ['endpoint' => $input['endpoint'], 'keys' => $input['keys']], $renewRevision);

        return response()->noContent();
    }

    public function test(Request $request): JsonResponse
    {
        $input = $request->validate(['account_id' => ['required', 'string', 'uuid:7']]);
        abort_if(array_diff(array_keys($request->all()), ['account_id']) !== [], 422);
        $user = $this->user();
        abort_unless($input['account_id'] === (string) $user->getKey(), 409);

        return response()->json($this->subscriptions->queueTest($user, $request), 202);
    }

    public function testResult(Request $request, string $id): JsonResponse
    {
        return response()->json($this->subscriptions->testResult($this->user(), $request->session()->getId(), $id));
    }

    public function destroy(Request $request): Response
    {
        $input = $request->validate(['account_id' => ['required', 'string', 'uuid:7']]);
        $user = $this->user();
        abort_unless($input['account_id'] === (string) $user->getKey(), 409);
        $this->subscriptions->unregister($user, $request->session()->getId());

        return response()->noContent();
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}

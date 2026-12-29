<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PortalSession;
use App\Models\User;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use App\Realtime\Presence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Validation\ValidationException;

final class RealtimeController
{
    public function __construct(private readonly PortalSession $portal, private readonly Presence $presence) {}

    public function channel(Request $request): JsonResponse
    {
        $this->admittedUser($request);
        $transport = Invalidation::publicEndpoint();
        if ($transport === null) {
            return response()->json(['enabled' => false, 'channel' => null, 'transport' => null]);
        }

        $channel = $this->eligibleChannel($request);

        return response()->json(['enabled' => true, 'channel' => $channel, 'transport' => $transport]);
    }

    public function authorizeChannel(Request $request): JsonResponse
    {
        $this->admittedUser($request);
        abort_unless(Invalidation::publicEndpoint() !== null, 404);
        abort_unless($request->headers->get('Origin') === config('app.url'), 403);
        $validated = $request->validate([
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string', 'regex:/\Aprivate-portal\.[a-f0-9]{64}\z/'],
        ]);
        abort_unless(hash_equals($this->eligibleChannel($request), $validated['channel_name']), 403);

        return response()->json(Broadcast::connection('reverb')->validAuthenticationResponse($request, true));
    }

    public function presence(Request $request): JsonResponse
    {
        $user = $this->admittedUser($request);
        abort_unless($request->headers->get('Origin') === config('app.url'), 403);
        if (array_diff(array_keys($request->all()), ['client_id', 'focused']) !== []) {
            throw ValidationException::withMessages(['presence' => ['Unexpected fields.']]);
        }
        $input = $request->validate([
            'client_id' => ['required', 'string', 'regex:/\A[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\z/'],
            'focused' => ['required', 'boolean:strict'],
        ]);

        return response()->json(['enabled' => $this->presence->beat($user, $request->session()->getId(), $input['client_id'], $input['focused'])]);
    }

    private function admittedUser(Request $request): User
    {
        $user = $this->portal->user();
        abort_if($user === null, 401);
        abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true), 403);

        return $user;
    }

    private function eligibleChannel(Request $request): string
    {
        $user = $this->admittedUser($request);
        if (! $this->presence->enabled()) {
            $capabilities = $this->portal->grantedCapabilities($user);
            abort_unless($this->portal->state($request) === 'authenticated' && array_intersect(array_map(fn (InvalidationTopic $topic): string => $topic->permission(), InvalidationTopic::cases()), $capabilities) !== [], 403);
        }

        return Invalidation::channel($user, $request->session()->getId());
    }
}

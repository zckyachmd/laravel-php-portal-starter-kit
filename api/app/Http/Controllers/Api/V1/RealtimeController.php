<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PortalSession;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Broadcast;

final class RealtimeController
{
    public function __construct(private readonly PortalSession $portal) {}

    public function channel(Request $request): JsonResponse
    {
        $transport = Invalidation::publicEndpoint();
        if ($transport === null) {
            return response()->json(['enabled' => false, 'channel' => null, 'transport' => null]);
        }

        $channel = $this->eligibleChannel($request);

        return response()->json(['enabled' => true, 'channel' => $channel, 'transport' => $transport]);
    }

    public function authorizeChannel(Request $request): JsonResponse
    {
        abort_unless(Invalidation::publicEndpoint() !== null, 404);
        abort_unless($request->headers->get('Origin') === config('app.url'), 403);
        $validated = $request->validate([
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string', 'regex:/\Aprivate-portal\.[a-f0-9]{64}\z/'],
        ]);
        abort_unless(hash_equals($this->eligibleChannel($request), $validated['channel_name']), 403);

        return response()->json(Broadcast::connection('reverb')->validAuthenticationResponse($request, true));
    }

    private function eligibleChannel(Request $request): string
    {
        $user = $this->portal->user();
        abort_unless($user !== null && $this->portal->state($request) === 'authenticated', 403);
        $capabilities = $this->portal->grantedCapabilities($user);
        abort_unless(array_intersect(array_map(fn (InvalidationTopic $topic): string => $topic->permission(), InvalidationTopic::cases()), $capabilities) !== [], 403);

        return Invalidation::channel($user, $request->session()->getId());
    }
}

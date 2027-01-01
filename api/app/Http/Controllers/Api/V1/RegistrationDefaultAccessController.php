<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Admissions\ActivateRegistrationDefaultAccess;
use App\Actions\Admissions\UpdateRegistrationDefaultAccess;
use App\Queries\Admissions\RegistrationDefaultAccessQuery;
use App\Services\Access\RegistrationDefaultAccess;
use App\Services\Access\RegistrationDefaultSelection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class RegistrationDefaultAccessController
{
    public function __construct(private readonly RegistrationDefaultSelection $selection, private readonly RegistrationDefaultAccess $policy, private readonly RegistrationDefaultAccessQuery $read, private readonly UpdateRegistrationDefaultAccess $update, private readonly ActivateRegistrationDefaultAccess $activation) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->read->presentation($this->selection->viewer($request)));
    }

    public function targets(Request $request): JsonResponse
    {
        $actor = $this->selection->viewer($request);
        abort_unless($this->policy->canManage($actor), 403);
        $input = $request->validate(['team_id' => ['nullable', 'uuid'], 'q' => ['nullable', 'string', 'max:100']]);

        return response()->json($this->read->targets($actor, $input['team_id'] ?? null, $input['q'] ?? ''));
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->selection->viewer($request);
        abort_unless($this->policy->canManage($actor), 403);
        $input = $request->validate([
            'enabled' => ['required', 'boolean:strict'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'team_id' => ['present', 'nullable', 'uuid'],
            'role_ids' => ['present', 'array', 'list', 'max:10'],
            'role_ids.*' => ['required', 'string', 'max:36', 'distinct:strict'],
        ]);
        abort_unless(count(array_diff(array_keys($request->all()), ['enabled', 'version', 'team_id', 'role_ids'])) === 0, 422);

        return response()->json($this->update->execute($request, $actor, $input));
    }

    public function activate(Request $request): Response
    {
        abort_unless($request->all() === [], 422);
        $this->activation->execute($request);

        return response()->noContent();
    }
}

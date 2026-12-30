<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\JoinCodeService;
use App\Actions\Admissions\MutateJoinCode;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

final class JoinCodeController
{
    public function __construct(private readonly JoinCodeService $codes, private readonly MutateJoinCode $mutations) {}

    public function index(Request $request, string $team): JsonResponse
    {
        $input = $request->validate(['search' => ['sometimes', 'nullable', 'string', 'max:100'], 'state' => ['sometimes', 'in:all,active,exhausted,expired,revoked,invalidated'], 'sort' => ['sometimes', 'in:name,expires'], 'direction' => ['sometimes', 'in:asc,desc'], 'page' => ['sometimes', 'integer', 'min:1', 'max:100000']]);

        return response()->json($this->codes->listing($request, $team, $input));
    }

    public function roles(Request $request, string $team): JsonResponse
    {
        $input = $request->validate(['search' => ['sometimes', 'nullable', 'string', 'max:100']]);

        return response()->json($this->codes->roles($request, $team, trim($input['search'] ?? '')));
    }

    public function issue(Request $request, string $team): JsonResponse
    {
        $this->fields($request, ['name', 'role_id', 'role_definition_version', 'expires_at', 'join_limit', 'eligibility']);
        $input = $request->validate(['name' => ['required', 'string', 'max:100'], 'role_id' => ['required', 'uuid'], 'role_definition_version' => $this->version(), 'expires_at' => ['required', 'string', 'date_format:Y-m-d\\TH:i:s\\Z'], 'join_limit' => ['required', 'integer:strict', 'min:1', 'max:100'], 'eligibility' => ['required', 'array']]);

        return response()->json($this->mutations->issue($request, $team, $input), 201);
    }

    public function rotate(Request $request, string $team, string $id): JsonResponse
    {
        $this->fields($request, ['version']);
        $input = $request->validate(['version' => $this->version()]);

        return response()->json($this->mutations->rotate($request, $team, $id, $input['version']));
    }

    public function revoke(Request $request, string $team, string $id): JsonResponse
    {
        $this->fields($request, ['version', 'reason']);
        $input = $request->validate(['version' => $this->version(), 'reason' => ['required', 'string', 'max:500']]);

        return response()->json($this->mutations->revoke($request, $team, $id, $input['version'], trim($input['reason'])));
    }

    private function version(): array
    {
        return ['required', 'integer:strict', 'min:1', 'max:9007199254740990'];
    }

    private function fields(Request $request, array $allowed): void
    {
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            throw ValidationException::withMessages(['join_code' => ['Unexpected join-code fields.']]);
        }
    }
}

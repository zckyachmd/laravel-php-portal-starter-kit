<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\InvitationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class InvitationController
{
    public function __construct(private readonly InvitationService $invitations) {}

    public function index(Request $request, ?string $team = null): JsonResponse
    {
        $input = $request->validate(['search' => ['sometimes', 'nullable', 'string', 'max:100'], 'state' => ['sometimes', 'in:all,pending,accepted,declined,revoked,expired,invalidated,superseded'], 'sort' => ['sometimes', 'in:recipient,expires'], 'direction' => ['sometimes', 'in:asc,desc'], 'page' => ['sometimes', 'integer', 'min:1', 'max:100000']]);

        return response()->json($this->invitations->listing($request, $team, $input));
    }

    public function export(Request $request): Response
    {
        $this->fields($request, ['team_id', 'filters', 'columns']);
        $input = $request->validate([
            'team_id' => ['sometimes', 'nullable', 'uuid'],
            'filters' => ['present', 'array:search,state,sort,direction'],
            'filters.search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'filters.state' => ['sometimes', 'in:all,pending,accepted,declined,revoked,expired,invalidated,superseded'],
            'filters.sort' => ['sometimes', 'in:recipient,expires'],
            'filters.direction' => ['sometimes', 'in:asc,desc'],
            'columns' => ['required', 'array', 'list', 'min:1', 'max:'.count(InvitationService::EXPORT_COLUMNS)],
            'columns.*' => ['required', 'string', 'distinct:strict', Rule::in(InvitationService::EXPORT_COLUMNS)],
        ]);
        $csv = $this->invitations->export($request, $input['team_id'] ?? null, $input['filters'], $input['columns']);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="invitations.csv"',
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function recipients(Request $request, ?string $team = null): JsonResponse
    {
        $input = $request->validate(['search' => ['required', 'string', 'max:255']]);

        return response()->json($this->invitations->recipients($request, $team, $input['search']));
    }

    public function roles(Request $request, ?string $team = null): JsonResponse
    {
        $input = $request->validate([...$this->recipientRules($request), 'search' => ['sometimes', 'nullable', 'string', 'max:100']]);

        return response()->json($this->invitations->eligibleRoles($request, $team, $input, trim($input['search'] ?? '')));
    }

    public function issue(Request $request, ?string $team = null): JsonResponse
    {
        $this->fields($request, ['recipient_id', 'recipient_kind', 'recipient_email', 'role_id', 'role_definition_version', 'delivery_method', 'expires_in_hours']);
        $input = $request->validate([...$this->recipientRules($request), 'role_id' => ['required', 'string', 'max:40'], 'role_definition_version' => $this->version(), 'delivery_method' => ['required', 'in:email_link,manual_code'], 'expires_in_hours' => $this->hours()]);

        return response()->json($this->invitations->issue($request, $team, $input), 201);
    }

    public function appRotate(Request $request, string $id): JsonResponse
    {
        return $this->rotate($request, null, $id);
    }

    public function teamRotate(Request $request, string $team, string $id): JsonResponse
    {
        return $this->rotate($request, $team, $id);
    }

    private function rotate(Request $request, ?string $team, string $id): JsonResponse
    {
        $this->fields($request, ['version', 'expires_in_hours']);
        $input = $request->validate(['version' => $this->version(), 'expires_in_hours' => $this->hours()]);

        return response()->json($this->invitations->rotate($request, $team, $id, $input['version'], $input['expires_in_hours']));
    }

    public function appRevoke(Request $request, string $id): JsonResponse
    {
        return $this->revoke($request, null, $id);
    }

    public function teamRevoke(Request $request, string $team, string $id): JsonResponse
    {
        return $this->revoke($request, $team, $id);
    }

    private function revoke(Request $request, ?string $team, string $id): JsonResponse
    {
        $this->fields($request, ['version', 'reason']);
        $input = $request->validate(['version' => $this->version(), 'reason' => ['required', 'string', 'max:500']]);

        return response()->json($this->invitations->revoke($request, $team, $id, $input['version'], trim($input['reason'])));
    }

    public function prepare(Request $request): Response
    {
        $this->fields($request, ['code']);
        $input = $request->validate(['code' => ['required', 'string', 'regex:/\A[A-Za-z0-9_-]{43}\z/D']]);
        $this->invitations->prepare($request, $input['code']);

        return response()->noContent();
    }

    public function clear(Request $request): Response
    {
        $this->invitations->clear($request);

        return response()->noContent();
    }

    public function review(Request $request): JsonResponse
    {
        return response()->json($this->invitations->review($request));
    }

    public function accept(Request $request): Response
    {
        return $this->decide($request, true);
    }

    public function decline(Request $request): Response
    {
        return $this->decide($request, false);
    }

    private function decide(Request $request, bool $accept): Response
    {
        $this->fields($request, ['version']);
        $input = $request->validate(['version' => $this->version()]);
        $this->invitations->decide($request, $input['version'], $accept);

        return response()->noContent();
    }

    private function recipientRules(Request $request): array
    {
        $new = $request->input('recipient_kind') === 'new_account';

        return [
            'recipient_kind' => ['sometimes', 'required', 'in:registered,new_account'],
            'recipient_id' => $new ? ['missing'] : ['required', 'string', 'regex:/\A[1-9][0-9]{0,18}\z/'],
            'recipient_email' => $new ? ['required', 'string', 'email', 'max:255'] : ['missing'],
        ];
    }

    private function version(): array
    {
        return ['required', 'integer:strict', 'min:1', 'max:9007199254740990'];
    }

    private function hours(): array
    {
        return ['required', 'integer:strict', 'in:24,72,168'];
    }

    private function fields(Request $request, array $allowed): void
    {
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            throw ValidationException::withMessages(['invitation' => ['Unexpected invitation fields.']]);
        }
    }
}

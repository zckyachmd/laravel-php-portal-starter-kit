<?php

namespace App\Http\Controllers\Api\V1;

use App\News\NewsDraft;
use App\News\NewsManagement;
use App\News\NewsMutation;
use App\News\NewsReader;
use App\News\NewsScope;
use App\News\NewsWriter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

final class NewsController
{
    public function __construct(private readonly NewsReader $reader, private readonly NewsManagement $management, private readonly NewsWriter $writer) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['limit' => ['sometimes', 'integer', 'min:1', 'max:50'], 'search' => ['sometimes', 'string', 'max:120'], 'audience' => ['sometimes', 'in:all,global,teams'], 'unread' => ['sometimes', 'boolean']]);

        return response()->json(['data' => $this->reader->listing($request, (int) ($data['limit'] ?? 20), $data['search'] ?? '', $data['audience'] ?? 'all', (bool) ($data['unread'] ?? false))]);
    }

    public function markRead(Request $request): Response
    {
        $data = $request->validate(['ids' => ['required', 'array', 'list', 'min:1', 'max:50'], 'ids.*' => ['string', 'uuid', 'distinct']]);
        $this->reader->markRead($request, $data['ids']);

        return response()->noContent();
    }

    public function dashboard(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->reader->dashboard($request)]);
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->reader->detail($request, (string) $request->route('id')));
    }

    public function managementIndex(Request $request): JsonResponse
    {
        $data = $request->validate([
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'], 'page_size' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'search' => ['sometimes', 'string', 'max:120'], 'status' => ['sometimes', 'in:all,draft,published,expired,archived'], 'audience' => ['sometimes', 'in:all,global,teams'],
        ]);

        return response()->json($this->management->listing($request, $data));
    }

    public function managementShow(Request $request): JsonResponse
    {
        return response()->json($this->management->detail($request, (string) $request->route('id')));
    }

    public function delivery(Request $request): JsonResponse
    {
        return response()->json($this->management->delivery($request, (string) $request->route('id')));
    }

    public function options(Request $request): JsonResponse
    {
        $data = $request->validate(['search' => ['sometimes', 'string', 'max:120'], 'page' => ['sometimes', 'integer', 'min:1', 'max:1000'], 'selected' => ['sometimes', 'string', 'max:1849']]);
        $selected = isset($data['selected']) && $data['selected'] !== '' ? explode(',', $data['selected']) : [];
        abort_unless(count($selected) <= 50 && count(array_unique($selected)) === count($selected) && array_all($selected, fn ($id) => Str::isUuid($id)), 422);

        return response()->json($this->management->options($request, $data['search'] ?? '', (int) ($data['page'] ?? 1), $selected));
    }

    public function create(Request $request): JsonResponse
    {
        $data = $request->validate($this->draftRules());

        return response()->json($this->writer->create($request, $this->draft($data), $data['policy_version']), 201);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([...$this->draftRules(), 'revision' => $this->versionRule()]);

        return response()->json($this->writer->update($request, (string) $request->route('id'), $data['revision'], $this->draft($data), $data['policy_version']));
    }

    public function review(Request $request): JsonResponse
    {
        $data = $request->validate(['revision' => $this->versionRule(), 'policy_version' => $this->versionRule()]);

        return response()->json($this->management->review($request, (string) $request->route('id'), NewsMutation::from((string) $request->route('action')), $data['revision'], $data['policy_version']));
    }

    public function commit(Request $request): JsonResponse
    {
        $data = $request->validate(['revision' => $this->versionRule(), 'policy_version' => $this->versionRule(), 'review_token' => ['required', 'string', 'size:64']]);

        return response()->json($this->management->commit($request, (string) $request->route('id'), NewsMutation::from((string) $request->route('action')), $data['revision'], $data['policy_version'], $data['review_token']));
    }

    /** @return array<string,list<string>> */
    private function draftRules(): array
    {
        return [
            'policy_version' => $this->versionRule(), 'scope_kind' => ['required', 'in:global,teams'],
            'team_ids' => ['present', 'array', 'list', 'max:50'], 'team_ids.*' => ['string', 'uuid', 'distinct'],
            'title' => ['required', 'string', 'max:120'], 'body_markdown' => ['required', 'string', 'max:12000'],
            'expiry_days' => ['required', 'integer:strict', 'min:1', 'max:365'], 'pinned' => ['required', 'boolean:strict'],
            'expires_at' => ['prohibited'], 'status' => ['prohibited'], 'publish_generation' => ['prohibited'],
        ];
    }

    /** @return list<string> */
    private function versionRule(): array
    {
        return ['required', 'integer:strict', 'min:1', 'max:9007199254740990'];
    }

    /** @param array<string,mixed> $data */
    private function draft(array $data): NewsDraft
    {
        try {
            return new NewsDraft($data['title'], $data['body_markdown'], NewsScope::from($data['scope_kind']), $data['team_ids'], $data['expiry_days'], $data['pinned']);
        } catch (InvalidArgumentException) {
            throw ValidationException::withMessages(['announcement' => 'Invalid announcement text, scope or expiry.']);
        }
    }
}

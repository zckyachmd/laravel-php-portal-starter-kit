<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Announcements\MarkAnnouncementRead;
use App\Actions\Announcements\RecordAnnouncementReadReceipt;
use App\Enums\Announcements\AnnouncementMutation;
use App\Enums\Exports\ExportFormat;
use App\Http\Requests\Api\V1\Announcements\AnnouncementDraftRequest;
use App\Http\Requests\Api\V1\Announcements\AnnouncementIndexRequest;
use App\Http\Requests\Api\V1\Announcements\AnnouncementManagementIndexRequest;
use App\Http\Requests\Api\V1\Announcements\AnnouncementOptionsRequest;
use App\Http\Requests\Api\V1\Announcements\AnnouncementReadersRequest;
use App\Http\Requests\Api\V1\Announcements\AnnouncementScheduleInput;
use App\Queries\Announcements\AnnouncementReaderQuery;
use App\Services\Access\AdmissionAccess;
use App\Services\Announcements\AnnouncementManagement;
use App\Services\Announcements\AnnouncementScheduling;
use App\Services\Announcements\AnnouncementWriter;
use App\Services\Operations\OperationsExports;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class AnnouncementController
{
    public function __construct(private readonly AnnouncementReaderQuery $reader, private readonly AnnouncementManagement $management, private readonly AnnouncementWriter $writer) {}

    public function index(AnnouncementIndexRequest $request): JsonResponse
    {
        $data = $request->validated();

        return response()->json(['data' => $this->reader->listing($request, (int) ($data['limit'] ?? 20), $data['search'] ?? '', $data['audience'] ?? 'all', (bool) ($data['unread'] ?? false))]);
    }

    public function markRead(Request $request, MarkAnnouncementRead $action): Response
    {
        $data = $request->validate(['ids' => ['required', 'array', 'list', 'min:1', 'max:50'], 'ids.*' => ['string', 'uuid', 'distinct']]);
        $action->execute($request, $data['ids']);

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

    public function recordReadReceipt(Request $request, RecordAnnouncementReadReceipt $action): Response
    {
        $data = $request->validate(['publish_generation' => ['required', 'integer:strict', 'min:1', 'max:1']]);
        $action->execute($request, (string) $request->route('id'), $data['publish_generation']);

        return response()->noContent();
    }

    public function exportReaders(Request $request, OperationsExports $exports, AdmissionAccess $admission): JsonResponse
    {
        $data = $request->validate(['format' => ['required', Rule::in(ExportFormat::supported())]]);
        $actor = $admission->actor($request, manager: true);
        $team = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;

        return response()->json($exports->enqueueAnnouncementReaders($actor, $team, (string) $request->route('id'), ExportFormat::from($data['format'])), 202);
    }

    public function readersExportStatus(Request $request, OperationsExports $exports, AdmissionAccess $admission): JsonResponse
    {
        $actor = $admission->actor($request, manager: true);
        $team = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;

        return response()->json($exports->announcementReadersStatus($actor, $team, (string) $request->route('id'), (string) $request->route('export')));
    }

    public function readers(AnnouncementReadersRequest $request): JsonResponse
    {
        $data = $request->validated();

        return response()->json($this->management->readers($request, (string) $request->route('id'), (int) ($data['page'] ?? 1), (int) ($data['page_size'] ?? 20)));
    }

    public function managementIndex(AnnouncementManagementIndexRequest $request): JsonResponse
    {
        $data = $request->validated();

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

    public function options(AnnouncementOptionsRequest $request): JsonResponse
    {
        $data = $request->validated();
        $selected = isset($data['selected']) && $data['selected'] !== '' ? explode(',', $data['selected']) : [];
        abort_unless(count($selected) <= 50 && count(array_unique($selected)) === count($selected) && array_all($selected, fn ($id) => Str::isUuid($id)), 422);

        return response()->json($this->management->options($request, $data['search'] ?? '', (int) ($data['page'] ?? 1), $selected));
    }

    public function create(AnnouncementDraftRequest $request): JsonResponse
    {
        $data = $request->validated();

        return response()->json($this->writer->create($request, $request->draft(), $data['policy_version']), 201);
    }

    public function update(AnnouncementDraftRequest $request): JsonResponse
    {
        $data = $request->validated();

        return response()->json($this->writer->update($request, (string) $request->route('id'), $data['revision'], $request->draft(), $data['policy_version']));
    }

    public function review(Request $request, AnnouncementScheduleInput $scheduleInput): JsonResponse
    {
        if (in_array($request->route('action'), ['schedule', 'cancel-schedule'], true)) {
            $scheduling = app(AnnouncementScheduling::class);
            $data = $scheduleInput->validate($request, false);

            return response()->json($scheduling->review($request, (string) $request->route('id'), $data['revision'], $data['policy_version'], $data['scheduled_at'] ?? null, $data['timezone'] ?? null));
        }
        $data = $request->validate(['revision' => $this->versionRule(), 'policy_version' => $this->versionRule()]);

        return response()->json($this->management->review($request, (string) $request->route('id'), AnnouncementMutation::from((string) $request->route('action')), $data['revision'], $data['policy_version']));
    }

    public function commit(Request $request, AnnouncementScheduleInput $scheduleInput): JsonResponse
    {
        if (in_array($request->route('action'), ['schedule', 'cancel-schedule'], true)) {
            $scheduling = app(AnnouncementScheduling::class);
            $data = $scheduleInput->validate($request, true);

            return response()->json($scheduling->commit($request, (string) $request->route('id'), $data['revision'], $data['policy_version'], $data['review_token'], $data['scheduled_at'] ?? null, $data['timezone'] ?? null));
        }
        $data = $request->validate(['revision' => $this->versionRule(), 'policy_version' => $this->versionRule(), 'review_token' => ['required', 'string', 'size:64']]);

        return response()->json($this->management->commit($request, (string) $request->route('id'), AnnouncementMutation::from((string) $request->route('action')), $data['revision'], $data['policy_version'], $data['review_token']));
    }

    /** @return list<string> */
    private function versionRule(): array
    {
        return ['required', 'integer:strict', 'min:1', 'max:9007199254740990'];
    }
}

<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Mail\ReadProtectedMailDelivery;
use App\Http\Requests\Api\V1\Mail\MailDeliveryIndexRequest;
use App\Http\Requests\Api\V1\Mail\MailDeliveryRecipientsRequest;
use App\Services\Access\AdmissionAccess;
use App\Services\Mail\MailDeliveryMonitor;
use App\Services\Mail\MailDeliveryMonitorAccess;
use App\Services\Mail\MailDeliveryPermissionCatalog as Permission;
use App\Services\Mail\MailDeliveryReissue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class MailDeliveryController
{
    public function __construct(private readonly MailDeliveryMonitorAccess $access, private readonly MailDeliveryMonitor $monitor, private readonly ReadProtectedMailDelivery $protectedRead) {}

    public function index(MailDeliveryIndexRequest $request): JsonResponse
    {
        return $this->respond($this->monitor->listing($request->actor(), $request->validated()));
    }

    public function show(Request $request, string $delivery): JsonResponse
    {
        return $this->respond($this->monitor->detail($request, $this->access->actor($request, Permission::DETAIL), $delivery));
    }

    public function preview(Request $request, string $delivery): JsonResponse
    {
        $this->access->actor($request, Permission::DETAIL);
        abort_unless($request->isJson() && $request->query->count() === 0 && $request->json()->all() === [], 422);
        $data = $this->protectedRead->preview($request, $delivery);

        return $this->respond($data);
    }

    public function recipients(MailDeliveryRecipientsRequest $request, string $delivery, string $kind): JsonResponse
    {
        $input = $request->validated();

        return $this->respond($this->monitor->recipients($delivery, $kind, $input['page'] ?? 1, $input['search'] ?? null));
    }

    public function bcc(Request $request, string $delivery): JsonResponse
    {
        $this->access->actor($request, Permission::BCC);
        $input = $this->readProofInput($request, ['page' => ['sometimes', 'integer', 'min:1', 'max:10'], 'search' => ['sometimes', 'nullable', 'string', 'max:50']]);
        $data = $this->protectedRead->bcc($request, $delivery, $input['current_password'], $input['page'] ?? 1, $input['search'] ?? null);

        return $this->respond($data);
    }

    public function reveal(Request $request, string $delivery, string $recipient): JsonResponse
    {
        $this->access->actor($request, Permission::REVEAL);
        $input = $this->readProofInput($request);
        $data = $this->protectedRead->reveal($request, $delivery, $recipient, $input['current_password']);

        return $this->respond($data);
    }

    public function reissue(Request $request, string $delivery, string $action): JsonResponse
    {
        abort_unless(in_array($action, ['retry', 'resend'], true), 404);
        $actor = $this->access->actor($request, $action === 'retry' ? Permission::RETRY : Permission::RESEND);
        app(AdmissionAccess::class)->freshProof($request);
        $input = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:240']]);
        $id = app(MailDeliveryReissue::class)->run($request, $actor, $delivery, $action, $input['reason']);

        return $this->respond(['id' => $id])->setStatusCode(202);
    }

    private function readProofInput(Request $request, array $additional = []): array
    {
        abort_unless($request->isJson() && $request->query->count() === 0
            && array_diff(array_keys($request->json()->all()), ['current_password', ...array_keys($additional)]) === [], 422);

        return $request->validate(['current_password' => ['required', 'string', 'regex:/\\A[^\\x00]{1,72}\\z/'], ...$additional]);
    }

    private function respond(array $data): JsonResponse
    {
        return response()->json($data)->header('Cache-Control', 'no-store, private')->header('Pragma', 'no-cache');
    }
}

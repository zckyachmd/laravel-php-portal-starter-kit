<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PortalSession;
use App\Inbox\NotificationCategory;
use App\Inbox\NotificationChannel;
use App\Inbox\NotificationPreferences;
use App\Models\User;
use App\News\NewsNotificationPreferences;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class AccountNotificationPreferenceController
{
    public function __construct(private readonly PortalSession $portal, private readonly NotificationPreferences $preferences) {}

    public function show(): JsonResponse
    {
        return response()->json($this->preferences->current($this->user()));
    }

    public function update(Request $request): JsonResponse
    {
        $input = $request->validate([
            'account_id' => ['required', 'string', 'max:20'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'changes' => ['required', 'array', 'list', 'size:1'],
            'changes.*' => ['required', 'array:category,channel,enabled'],
            'changes.*.category' => ['required', Rule::in([NotificationCategory::ExportJobs->value, NotificationCategory::Announcements->value])],
            'changes.*.channel' => ['required', Rule::in([NotificationChannel::BrowserPush->value])],
            'changes.*.enabled' => ['required', 'boolean:strict'],
        ]);
        abort_if(array_diff(array_keys($request->all()), ['account_id', 'version', 'changes']) !== [], 422);
        $user = $this->user();
        abort_unless($input['account_id'] === (string) $user->getKey(), 409);

        if ($input['changes'][0]['category'] === NotificationCategory::Announcements->value) {
            app(NewsNotificationPreferences::class)->update($request, $user, $input['version'], $input['changes'][0]['enabled']);

            return response()->json($this->preferences->current($user));
        }
        abort(422, 'Required account and export alerts follow device notification settings.');
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}

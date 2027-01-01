<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Notifications\NotificationCategory;
use App\Enums\Notifications\NotificationChannel;
use App\Models\User;
use App\Services\Announcements\AnnouncementEmailPreferences;
use App\Services\Announcements\AnnouncementNotificationPreferences;
use App\Services\Auth\PortalSession;
use App\Services\Chat\ChatNotificationPreferences;
use App\Services\Notifications\NotificationPreferences;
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
            'account_id' => ['required', 'string', 'uuid:7'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'changes' => ['required', 'array', 'list', 'size:1'],
            'changes.*' => ['required', 'array:category,channel,enabled'],
            'changes.*.category' => ['required', Rule::in([NotificationCategory::ExportJobs->value, NotificationCategory::Announcements->value, NotificationCategory::Chat->value])],
            'changes.*.channel' => ['required', Rule::in([NotificationChannel::BrowserPush->value, NotificationChannel::Email->value])],
            'changes.*.enabled' => ['required', 'boolean:strict'],
        ]);
        abort_if(array_diff(array_keys($request->all()), ['account_id', 'version', 'changes']) !== [], 422);
        $user = $this->user();
        abort_unless($input['account_id'] === (string) $user->getKey(), 409);

        if ($input['changes'][0]['channel'] === NotificationChannel::Email->value) {
            abort_unless($input['changes'][0]['category'] === NotificationCategory::Announcements->value, 422);
            app(AnnouncementEmailPreferences::class)->update($request, $user, $input['version'], $input['changes'][0]['enabled']);

            return response()->json($this->preferences->current($user));
        }
        if ($input['changes'][0]['category'] === NotificationCategory::Announcements->value) {
            app(AnnouncementNotificationPreferences::class)->update($request, $user, $input['version'], $input['changes'][0]['enabled']);

            return response()->json($this->preferences->current($user));
        }
        if ($input['changes'][0]['category'] === NotificationCategory::Chat->value) {
            app(ChatNotificationPreferences::class)->update($request, $user, $input['version'], $input['changes'][0]['enabled']);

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

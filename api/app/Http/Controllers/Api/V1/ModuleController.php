<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Mail\MailDeliveryNavigation;
use App\Services\Modules\ModuleRegistry;
use App\Services\Modules\NavigationSettings;
use App\Services\Modules\NavigationTree;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** @phpstan-import-type Node from NavigationTree */
final class ModuleController
{
    public function __construct(private readonly PortalSession $portal, private readonly ModuleRegistry $registry, private readonly NavigationSettings $settings, private readonly NavigationTree $tree) {}

    public function show(Request $request): JsonResponse
    {
        $actor = $this->authorize($request);
        $state = $this->settings->current();

        return $this->presentation($state, $actor);
    }

    public function navigation(Request $request): JsonResponse
    {
        $state = $this->settings->current();

        $nodes = $this->tree->project($state['navigation'], $this->portal->capabilities($request));

        return response()->json(['version' => $state['version'], 'navigation' => app(MailDeliveryNavigation::class)->project($nodes, $this->portal->user())]);
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->authorize($request, manage: true);
        if (array_diff(array_keys($request->all()), ['version', 'navigation']) !== []) {
            throw ValidationException::withMessages(['navigation' => ['Only navigation presentation can be updated.']]);
        }
        $validated = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'navigation' => ['required', 'array', 'list', 'max:100'],
        ]);
        $state = DB::transaction(function () use ($request, $actor, $validated): array {
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request, manage: true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);

            return $this->settings->change($locked, $validated['version'], $validated['navigation']);
        });

        return $this->presentation($state, $actor);
    }

    /** @param array{version:int,navigation:list<Node>} $state */
    private function presentation(array $state, User $actor): JsonResponse
    {
        $links = array_column(array_filter($state['navigation'], fn (array $n): bool => $n['kind'] === 'link'), null, 'module_key');
        $modules = array_map(function (array $module) use ($links): array {
            $link = $links[$module['key']] ?? null;
            if ($link !== null) {
                foreach (['label_en', 'label_id', 'icon', 'shown'] as $field) {
                    $module[$field] = $link[$field];
                }
            }

            return $module;
        }, $this->registry->modules());

        return response()->json([...$state, 'can_manage' => in_array(ModuleRegistry::MANAGE, $this->portal->grantedCapabilities($actor), true), 'icons' => ModuleRegistry::ICONS, 'modules' => $modules]);
    }

    private function authorize(Request $request, bool $manage = false): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $user = $this->portal->user();
        abort_unless($user !== null, 401);
        $capabilities = $this->portal->grantedCapabilities($user);
        abort_unless(in_array(ModuleRegistry::VIEW, $capabilities, true) && (! $manage || in_array(ModuleRegistry::MANAGE, $capabilities, true)), 403);

        return $user;
    }
}

<?php

namespace App\Services\Mail;

use App\Models\User;

final class MailDeliveryNavigation
{
    /** Runtime-only system link; never modifies the persisted navigation catalogue. */
    public function project(array $nodes, ?User $actor): array
    {
        $access = app(MailDeliveryMonitorAccess::class);
        if ($actor === null || ! $access->configured() || ! $access->permits($actor, MailDeliveryPermissionCatalog::VIEW)) {
            return $nodes;
        }
        $group = collect($nodes)->firstWhere('id', 'communication');
        if ($group === null) {
            $roots = collect($nodes)->whereNull('parent_id');
            $workspace = $roots->firstWhere('id', 'workspace');
            $position = $workspace === null ? ($roots->isEmpty() ? 0 : (int) $roots->max('position') + 1) : (int) $workspace['position'] + 1;
            foreach ($nodes as &$node) {
                if ($node['parent_id'] === null && $node['position'] >= $position) {
                    $node['position']++;
                }
            }
            unset($node);
            $nodes[] = ['id' => 'communication', 'kind' => 'group', 'parent_id' => null,
                'position' => $position, 'label_en' => 'Communication', 'label_id' => 'Komunikasi', 'icon' => null, 'route_key' => null, 'locked' => true];
        }
        $siblings = collect($nodes)->where('parent_id', 'communication');
        $position = $siblings->isEmpty() ? 0 : (int) $siblings->max('position') + 1;
        $nodes[] = ['id' => 'email-delivery', 'kind' => 'link', 'parent_id' => 'communication',
            'position' => $position, 'label_en' => 'Email Delivery', 'label_id' => 'Pengiriman Email',
            'icon' => 'lucide:mail', 'route_key' => 'email-delivery', 'locked' => true];

        return $nodes;
    }
}

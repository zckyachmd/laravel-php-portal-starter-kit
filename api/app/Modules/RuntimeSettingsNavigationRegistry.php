<?php

namespace App\Modules;

final class RuntimeSettingsNavigationRegistry extends ModuleRegistry
{
    public function modules(): array
    {
        return [...(new OperationsNavigationRegistry)->modules(),
            $this->module('settings-operations', 'Operations', 'Operasi', 'Manage aggregate analytics and export policies.', 'Kelola kebijakan analitik agregat dan ekspor.', 'settings-operations', 'settings.operations.view', 'lucide:sliders-horizontal')];
    }

    public function defaults(): array
    {
        $tree = array_map(function (array $node): array {
            if ($node['id'] === 'administration') {
                $node['label_en'] = 'Management';
                $node['label_id'] = 'Manajemen';
            } elseif ($node['id'] === 'operations') {
                $node['label_en'] = 'System';
                $node['label_id'] = 'Sistem';
            } elseif ($node['id'] === 'settings') {
                $node['parent_id'] = 'operations';
                $node['position'] = 2;
            }

            return $node;
        }, (new OperationsNavigationRegistry)->defaults());

        return [...$tree,
            ['id' => 'settings-operations', 'kind' => 'link', 'parent_id' => 'settings', 'position' => 2, 'label_en' => 'Operations', 'label_id' => 'Operasi', 'icon' => 'lucide:sliders-horizontal', 'module_key' => 'settings-operations', 'shown' => true, 'locked' => true]];
    }
}

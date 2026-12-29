<?php

namespace App\Modules;

/** Frozen Operations catalogue activation. Older migration catalogues stay unchanged. */
final class OperationsNavigationRegistry extends ModuleRegistry
{
    public function modules(): array
    {
        $logs = $this->module('logs', 'Logs', 'Log', 'Scoped activity and audit history.', 'Riwayat aktivitas dan audit sesuai lingkup.', 'logs', null, 'lucide:list-checks');
        $logs['permission_any_of'] = ['activity.view', 'audit.view'];

        return [...(new UnifiedAuthenticationNavigationRegistry)->modules(), $logs,
            $this->module('analytics', 'Analytics', 'Analitik', 'Aggregate module usage and service behavior.', 'Penggunaan modul dan perilaku layanan secara agregat.', 'analytics', 'analytics.view', 'lucide:chart-no-axes-combined')];
    }

    public function defaults(): array
    {
        return [...(new UnifiedAuthenticationNavigationRegistry)->defaults(),
            ['id' => 'operations', 'kind' => 'group', 'parent_id' => null, 'position' => 2, 'label_en' => 'Operations', 'label_id' => 'Operasi', 'icon' => null, 'module_key' => null, 'shown' => true, 'locked' => true],
            ['id' => 'logs', 'kind' => 'link', 'parent_id' => 'operations', 'position' => 0, 'label_en' => 'Logs', 'label_id' => 'Log', 'icon' => 'lucide:list-checks', 'module_key' => 'logs', 'shown' => true, 'locked' => true],
            ['id' => 'analytics', 'kind' => 'link', 'parent_id' => 'operations', 'position' => 1, 'label_en' => 'Analytics', 'label_id' => 'Analitik', 'icon' => 'lucide:chart-no-axes-combined', 'module_key' => 'analytics', 'shown' => true, 'locked' => true]];
    }
}

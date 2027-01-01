<?php

namespace App\Services\Audit;

use App\Models\User;
use App\Services\Operations\OperationsLogSearch;
use LogicException;

final class SettingsActivity
{
    public function __construct(private readonly ActivityRecorder $recorder) {}

    public function changed(User $actor, string $source, int $revision, array $before, array $after, ?string $domain = null): void
    {
        [$booleans, $integers, $targetType] = match ($source) {
            'settings_runtime' => [OperationsLogSearch::SETTINGS_BOOLEAN, OperationsLogSearch::SETTINGS_INTEGER, 'policy'],
            'settings_access' => [OperationsLogSearch::ACCESS_BOOLEAN, [], 'policy'],
            'settings_app' => [OperationsLogSearch::APP_BOOLEAN, [], 'settings'],
            default => throw new LogicException('Unregistered settings evidence source.'),
        };
        $changes = [];
        foreach ($booleans as $key) {
            $old = $this->boolean($before[$key] ?? null);
            $new = $this->boolean($after[$key] ?? null);
            if ($old !== $new) {
                $changes['settings.'.$key] = ['before' => $old, 'after' => $new];
            }
        }
        foreach ($integers as $key) {
            if (! array_key_exists($key, $before) || ! array_key_exists($key, $after)) {
                continue;
            }
            $old = is_int($before[$key]) ? (string) $before[$key] : 'Off';
            $new = is_int($after[$key]) ? (string) $after[$key] : 'Off';
            if ($old !== $new) {
                $changes['settings.'.$key] = ['before' => $old, 'after' => $new];
            }
        }
        if ($source === 'settings_app') {
            // Record which presentation/contact fields changed without copying
            // contact addresses, user text, media revisions or image contents.
            foreach (['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'brand', 'palette'] as $key) {
                if (array_key_exists($key, $before) && array_key_exists($key, $after) && $before[$key] !== $after[$key]) {
                    $changes['application.'.$key] = ['before' => null, 'after' => 'Changed'];
                }
            }
        }
        $this->recorder->record($source, 'updated', $actor, 'settings', $targetType, revision: $revision, revisionDomain: $domain, changes: $changes, targetRef: $domain);
    }

    public function navigation(User $actor, int $revision): void
    {
        $this->recorder->record('navigation', 'updated', $actor, 'modules', 'navigation', revision: $revision);
    }

    private function boolean(mixed $value): ?string
    {
        return match (true) {
            in_array($value, [true, 1, '1', 't'], true) => 'Enabled',
            in_array($value, [false, 0, '0', 'f'], true) => 'Disabled',
            default => null,
        };
    }
}

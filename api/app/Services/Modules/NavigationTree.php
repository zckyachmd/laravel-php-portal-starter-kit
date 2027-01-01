<?php

namespace App\Services\Modules;

use App\Enums\Installation\TeamsMode;
use App\Services\Installation\InstallationProfile;
use Closure;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * @phpstan-type Node array{id:string,kind:string,parent_id:?string,position:int,label_en:string,label_id:string,icon:?string,module_key:?string,shown:bool,locked:bool}
 * @phpstan-type ProjectedNode array{id:string,kind:string,parent_id:?string,position:int,label_en:string,label_id:string,icon:?string,route_key:?string,locked:bool}
 */
final class NavigationTree
{
    public function __construct(private readonly ModuleRegistry $registry) {}

    /** @param array<mixed> $input
     * @return list<Node>
     */
    public function validate(array $input): array
    {
        Validator::make(['navigation' => $input], [
            'navigation' => ['required', 'array', 'list', 'max:100'],
            'navigation.*' => ['required', 'array:id,kind,parent_id,position,label_en,label_id,icon,module_key,shown,locked'],
            'navigation.*.id' => ['required', 'string', 'max:128', 'distinct:strict'],
            'navigation.*.kind' => ['required', Rule::in(['group', 'folder', 'link'])],
            'navigation.*.parent_id' => ['present', 'nullable', 'string', 'max:128'],
            'navigation.*.position' => ['required', 'integer:strict', 'min:0', 'max:99'],
            'navigation.*.label_en' => ['required', 'string', 'max:80', 'not_regex:/[\x00-\x1f\x7f]/u'],
            'navigation.*.label_id' => ['required', 'string', 'max:80', 'not_regex:/[\x00-\x1f\x7f]/u'],
            'navigation.*.icon' => ['bail', 'present', 'nullable', 'string', 'max:64', static function (string $attribute, mixed $value, Closure $fail): void {
                if (! in_array($value, ModuleRegistry::ICONS, true)) {
                    $fail('validation.in')->translate();
                }
            }],
            'navigation.*.module_key' => ['present', 'nullable', 'string', 'max:128'],
            'navigation.*.shown' => ['required', 'boolean:strict'],
            'navigation.*.locked' => ['required', 'boolean:strict'],
        ])->validate();

        /** @var list<Node> $input */
        $nodes = [];
        foreach ($input as $node) {
            $this->ensure(trim($node['label_en']) !== '' && trim($node['label_id']) !== '');
            // Canonical key order allows meaningful no-op comparison independent of JSON serialization.
            $nodes[$node['id']] = [
                'id' => $node['id'], 'kind' => $node['kind'], 'parent_id' => $node['parent_id'], 'position' => $node['position'],
                'label_en' => trim($node['label_en']), 'label_id' => trim($node['label_id']), 'icon' => $node['icon'],
                'module_key' => $node['module_key'], 'shown' => $node['shown'], 'locked' => $node['locked'],
            ];
        }
        $defaults = array_column($this->registry->defaults(), null, 'id');
        $protected = array_filter($defaults, fn (array $node): bool => $node['locked']);
        $moduleKeys = array_column($this->registry->modules(), null, 'key');
        $seenLinks = [];
        $siblings = [];

        foreach ($nodes as $id => $node) {
            $parentId = $node['parent_id'];
            $parent = $parentId === null ? null : ($nodes[$parentId] ?? null);
            $this->ensure($parentId === null || ($parent !== null && $parentId !== $id));
            $this->ensure(match ($node['kind']) {
                'group' => $parentId === null,
                'folder' => $parentId === null || ($parent !== null && $parent['kind'] === 'group'),
                'link' => $parentId === null || ($parent !== null && in_array($parent['kind'], ['group', 'folder'], true)),
                default => false,
            });
            $this->ensure($parentId !== 'settings' || isset($protected[$id]));
            if (isset($protected[$id])) {
                $baseline = $protected[$id];
                $baseline['position'] = $node['position'];
                $this->ensure($baseline === $node);
            } else {
                $this->ensure(! $node['locked']);
                if ($node['kind'] !== 'link') {
                    $this->ensure(preg_match('/\A'.preg_quote($node['kind'], '/').'-[a-f0-9]{8}-[a-f0-9]{4}-[47][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\z/D', $id) === 1);
                }
            }
            if ($node['kind'] === 'link') {
                $key = $node['module_key'];
                $this->ensure($key !== null && $id === $key && isset($moduleKeys[$key]) && ! isset($seenLinks[$key]) && $node['icon'] !== null);
                $seenLinks[$key] = true;
                $this->ensure(isset($protected[$id]) || ($moduleKeys[$key]['availability'] === 'available' && ! $moduleKeys[$key]['protected']));
            } else {
                $this->ensure($node['module_key'] === null && $node['shown']);
            }
            $siblings[$parentId ?? ''][] = $node;
        }

        $this->ensure(count($seenLinks) === count($moduleKeys));
        foreach ($protected as $id => $node) {
            $this->ensure(isset($nodes[$id]));
        }
        $defaultGroups = [];
        foreach ($protected as $node) {
            $defaultGroups[$node['parent_id'] ?? ''][] = $node;
        }
        foreach ($siblings as $parent => &$group) {
            usort($group, fn (array $a, array $b): int => $a['position'] <=> $b['position']);
            foreach ($group as $position => $node) {
                $this->ensure($position === $node['position']);
            }
            $baseline = $defaultGroups[$parent] ?? [];
            usort($baseline, fn (array $a, array $b): int => $a['position'] <=> $b['position']);
            $this->ensure($this->registry->acceptsProtectedOrder($parent, array_column(array_values(array_filter($group, fn (array $n): bool => $n['locked'])), 'id'), array_column($baseline, 'id')));
        }
        unset($group);
        $ordered = [];
        $visit = function (?string $parent) use (&$visit, &$ordered, $siblings): void {
            foreach ($siblings[$parent ?? ''] ?? [] as $node) {
                $ordered[] = $node;
                $visit($node['id']);
            }
        };
        $visit(null);
        $this->ensure(count($ordered) === count($nodes));

        return $ordered;
    }

    private function ensure(bool $valid): void
    {
        if (! $valid) {
            throw ValidationException::withMessages(['navigation' => ['The navigation structure or protected settings are invalid.']]);
        }
    }

    /**
     * @param  list<Node>  $tree
     * @param  list<string>  $capabilities
     * @return list<ProjectedNode>
     */
    public function project(array $tree, array $capabilities): array
    {
        $modules = array_column($this->registry->modules(), null, 'key');
        $siblings = [];
        foreach ($tree as $node) {
            $siblings[$node['parent_id'] ?? ''][] = $node;
        }
        $visit = function (?string $parent) use (&$visit, $siblings, $modules, $capabilities): array {
            $result = [];
            $position = 0;
            foreach ($siblings[$parent ?? ''] ?? [] as $node) {
                $route = null;
                $children = [];
                if ($node['kind'] === 'link') {
                    $module = $modules[$node['module_key'] ?? ''] ?? null;
                    // Teams workspace projection requires a separate scoped resolver.
                    if (! $node['shown'] || $module === null || $module['scope'] !== 'global' || $module['availability'] !== 'available'
                        || $module['route_key'] === null) {
                        continue;
                    }
                    $required = $module['permission_any_of'] ?? ($module['permission'] === null ? [] : [$module['permission']]);
                    $authorized = array_intersect($required, $capabilities) !== [];
                    if ($module['key'] === 'roles') {
                        $authorized = in_array('roles.view', $capabilities, true)
                            || (app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace
                                && in_array('teams.view', $capabilities, true)
                                && in_array('teams.roles.manage', $capabilities, true));
                    }
                    if (! $authorized) {
                        continue;
                    }
                    $route = $module['route_key'];
                } else {
                    $children = $visit($node['id']);
                    if ($children === []) {
                        continue;
                    }
                }
                $result[] = ['id' => $node['id'], 'kind' => $node['kind'], 'parent_id' => $parent, 'position' => $position++, 'label_en' => $node['label_en'], 'label_id' => $node['label_id'], 'icon' => $node['icon'], 'route_key' => $route, 'locked' => $node['locked']];
                array_push($result, ...$children);
            }

            return $result;
        };

        return $visit(null);
    }
}

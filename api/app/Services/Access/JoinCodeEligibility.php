<?php

namespace App\Services\Access;

use Illuminate\Validation\ValidationException;

final class JoinCodeEligibility
{
    /** @return array{match:string,conditions:list<array>,groups:list<array>} */
    public function normalize(array $input, int $limit): array
    {
        $this->fields($input, ['match', 'conditions', 'groups']);
        $root = $this->group($input, true);
        $groups = $input['groups'];
        $this->assert(is_array($groups) && array_is_list($groups) && count($groups) <= 3);
        $root['groups'] = array_map(function ($group): array {
            $this->assert(is_array($group));

            return $this->group($group, false);
        }, $groups);
        $count = count($root['conditions']) + array_sum(array_map(fn (array $g): int => count($g['conditions']), $root['groups']));
        $this->assert($count <= 6 && ($limit === 1 || $count > 0));
        if ($limit > 1) {
            foreach ($this->branches($root) as $branch) {
                $types = array_column($branch, 'type');
                // Every alternative containing a local-part-only predicate needs its own domain restriction.
                $this->assert($types !== [] && (array_intersect($types, ['local_prefix', 'local_suffix', 'local_contains']) === []
                    || array_intersect($types, ['domain', 'exact_email', 'email_pattern']) !== []));
            }
        }

        return $root;
    }

    public function matches(array $rule, string $email): bool
    {
        $address = $this->email($email);
        if ($address === null) {
            return false;
        }
        [$local, $domain] = explode('@', $address, 2);
        $groups = array_map(fn (array $g): bool => $this->combine($g['match'], array_map(fn (array $c): bool => $this->conditionMatches($c, $address, $local, $domain), $g['conditions'])), $rule['groups']);
        $conditions = array_map(fn (array $c): bool => $this->conditionMatches($c, $address, $local, $domain), $rule['conditions']);

        return $this->combine($rule['match'], [...$conditions, ...$groups]);
    }

    private function group(array $input, bool $root): array
    {
        $this->fields($input, $root ? ['match', 'conditions', 'groups'] : ['match', 'conditions']);
        $match = $input['match'];
        $conditions = $input['conditions'];
        $this->assert(in_array($match, ['all', 'any'], true) && is_array($conditions) && array_is_list($conditions) && count($conditions) <= 6 && ($root || $conditions !== []));

        return ['match' => $match, 'conditions' => array_map(fn ($condition): array => $this->condition($condition), $conditions)];
    }

    private function condition(mixed $condition): array
    {
        $this->assert(is_array($condition));
        $type = $condition['type'] ?? null;
        $this->assert(in_array($type, ['exact_email', 'domain', 'local_prefix', 'local_suffix', 'local_contains', 'email_pattern'], true));
        $this->fields($condition, $type === 'domain' ? ['type', 'value', 'include_subdomains'] : ['type', 'value']);
        $value = $condition['value'];
        $this->assert(is_string($value) && strlen($value) <= 254 && trim($value) !== '');
        $value = strtolower(trim($value));
        if ($type === 'exact_email') {
            $this->assert($this->email($value) !== null);
        } elseif ($type === 'domain') {
            $this->assert($this->domain($value) && is_bool($condition['include_subdomains']));

            return ['type' => $type, 'value' => $value, 'include_subdomains' => $condition['include_subdomains']];
        } elseif ($type === 'email_pattern') {
            $parts = explode('@', $value);
            $this->assert(count($parts) === 2 && $this->domain($parts[1]) && substr_count($parts[0], '*') === 1 && strlen($parts[0]) >= 2 && strlen($parts[0]) <= 65);
            $this->assert($this->localLiteral(str_replace('*', '', $parts[0])));
        } else {
            $this->assert($this->localLiteral($value));
        }

        return ['type' => $type, 'value' => $value];
    }

    private function email(string $value): ?string
    {
        $value = strtolower(trim($value));
        $parts = explode('@', $value);
        if (strlen($value) > 254 || count($parts) !== 2 || ! $this->localLiteral($parts[0]) || str_starts_with($parts[0], '.') || str_ends_with($parts[0], '.') || str_contains($parts[0], '..') || ! $this->domain($parts[1])) {
            return null;
        }

        return $value;
    }

    private function domain(string $value): bool
    {
        if (strlen($value) > 253 || ! str_contains($value, '.')) {
            return false;
        }
        foreach (explode('.', $value) as $label) {
            if (preg_match('/\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\z/D', $label) !== 1) {
                return false;
            }
        }

        return true;
    }

    private function localLiteral(string $value): bool
    {
        return strlen($value) <= 64 && preg_match("/\\A[a-z0-9.!#$%&'+\\/=?^_`{|}~-]+\\z/D", $value) === 1;
    }

    private function conditionMatches(array $condition, string $email, string $local, string $domain): bool
    {
        $value = $condition['value'];

        return match ($condition['type']) {
            'exact_email' => $email === $value,
            'domain' => $domain === $value || ($condition['include_subdomains'] && str_ends_with($domain, '.'.$value)),
            'local_prefix' => str_starts_with($local, $value),
            'local_suffix' => str_ends_with($local, $value),
            'local_contains' => str_contains($local, $value),
            'email_pattern' => $this->patternMatches($value, $local, $domain),
            default => false,
        };
    }

    private function patternMatches(string $pattern, string $local, string $domain): bool
    {
        [$patternLocal, $patternDomain] = explode('@', $pattern, 2);
        [$prefix, $suffix] = explode('*', $patternLocal, 2);

        return $domain === $patternDomain && strlen($local) >= strlen($prefix) + strlen($suffix) && str_starts_with($local, $prefix) && str_ends_with($local, $suffix);
    }

    private function combine(string $match, array $results): bool
    {
        return $results === [] || ($match === 'all' ? ! in_array(false, $results, true) : in_array(true, $results, true));
    }

    /** @return list<list<array>> */
    private function branches(array $group): array
    {
        $terms = array_map(fn (array $c): array => [[$c]], $group['conditions']);
        foreach ($group['groups'] ?? [] as $child) {
            $terms[] = $this->branches($child);
        }
        if ($group['match'] === 'any') {
            return array_merge(...$terms);
        }
        $result = [[]];
        foreach ($terms as $term) {
            $next = [];
            foreach ($result as $branch) {
                foreach ($term as $alternative) {
                    $next[] = [...$branch, ...$alternative];
                }
            }
            $result = $next;
        }

        return $result;
    }

    private function fields(array $input, array $keys): void
    {
        $this->assert(count($input) === count($keys) && array_diff(array_keys($input), $keys) === []);
    }

    private function assert(bool $valid): void
    {
        if (! $valid) {
            throw ValidationException::withMessages(['eligibility' => ['Choose valid bounded verified-email conditions. Reusable local-part conditions must have an exact domain restriction in the same branch.']]);
        }
    }
}

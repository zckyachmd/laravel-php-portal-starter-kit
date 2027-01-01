<?php

namespace App\Queries\Admissions;

use App\Models\TeamRole;
use App\Services\Access\JoinCodeOfferAccess;
use App\Services\Access\JoinCodeRecord;
use App\Services\Settings\AccessSettings;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class JoinCodeDirectoryQuery
{
    public function __construct(
        private readonly JoinCodeOfferAccess $offerAccess,
        private readonly AccessSettings $settings,
        private readonly JoinCodeRegistryQuery $registry,
        private readonly JoinCodeRecord $records,
    ) {}

    public function listing(Request $request, string $teamId, array $filters): array
    {
        [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId);
        $policy = $this->settings->current();
        $query = $this->registry->filtered($this->records->scope($teamId), $filters, $policy);
        $total = $query->getCountForPagination();
        $page = $query->paginate(30, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / 30))), total: $total);

        return ['data' => array_map(fn (stdClass $row): array => $this->records->present($row, $policy, $actor, $team, $workspace), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total, 'can_create' => $policy['invitation_enabled']];
    }

    public function roles(Request $request, string $teamId, string $search): array
    {
        [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId);
        $query = TeamRole::query()->useWritePdo()->where('team_id', $teamId)->where('active', true);
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower(trim($search))).'%';
            $query->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]);
        }
        $items = [];
        foreach ($query->orderBy('name')->orderBy('id')->limit(200)->get() as $role) {
            try {
                $offer = $this->offerAccess->role($actor, $team, (string) $role->getKey(), $workspace);
                $items[] = ['id' => (string) $role->getKey(), 'name' => $offer->name, 'version' => (int) $offer->definition_version];
            } catch (ValidationException|ModelNotFoundException) {
                continue;
            } catch (HttpExceptionInterface $error) {
                if ($error->getStatusCode() >= 500) {
                    throw $error;
                }
            }
        }

        return ['items' => $items];
    }
}

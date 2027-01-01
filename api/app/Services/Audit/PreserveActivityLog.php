<?php

namespace App\Services\Audit;

use LogicException;
use Spatie\Activitylog\Actions\CleanActivityLogAction;

final class PreserveActivityLog extends CleanActivityLogAction
{
    public function execute(int $maxAgeInDays, ?string $logName = null): int
    {
        throw new LogicException('Audit visibility is not a deletion policy. Evidence retention requires reviewed maintenance.');
    }
}

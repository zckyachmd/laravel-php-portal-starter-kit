<?php

namespace App\News;

use Illuminate\Database\Query\Builder;

/** The active module audience/read adapter must be explicitly registered before runtime use. */
interface NewsFeatureEligibility
{
    public function assertWriter(NewsWriteContext $context, NewsDraft $draft, NewsMutation $action): void;

    /** Query selects only current exact feature-authorized readers, with scope/admission enforced. */
    public function readerUserIds(NewsWriteContext $context, NewsDraft $draft): Builder;
}

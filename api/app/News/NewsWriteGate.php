<?php

namespace App\News;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;

/** Deliberately not bound until exact News permission/feature activation is reviewed. */
interface NewsWriteGate
{
    public function authorize(Request $request, NewsMutation $action, int $expectedPolicyVersion): NewsWriteContext;

    public function assertScope(NewsWriteContext $context, NewsDraft $draft, NewsMutation $action): void;

    /** Server-owned query selecting eligible reader user IDs, not an actor-provided recipient list. */
    public function recipientUserIds(NewsWriteContext $context, NewsDraft $draft): Builder;
}

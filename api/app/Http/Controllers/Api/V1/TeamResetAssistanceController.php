<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Admissions\RequestTeamPasswordReset;
use App\Support\CanonicalUserId;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class TeamResetAssistanceController
{
    public function __invoke(Request $request, RequestTeamPasswordReset $assistance, string $team, string $user): Response
    {
        CanonicalUserId::parse($user);
        $assistance($request, $team, $user);

        return response()->noContent(202);
    }
}

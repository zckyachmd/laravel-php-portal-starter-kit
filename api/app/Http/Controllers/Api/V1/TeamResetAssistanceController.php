<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Admissions\RequestTeamPasswordReset;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class TeamResetAssistanceController
{
    public function __invoke(Request $request, RequestTeamPasswordReset $assistance, string $team, string $user): Response
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $user) === 1 && (string) (int) $user === $user, 404);
        $assistance($request, $team, $user);

        return response()->noContent(202);
    }
}

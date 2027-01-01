<?php

namespace App\Enums\Installation;

enum TeamsMode: string
{
    case SingleWorkspace = 'single_workspace';
    case TeamWorkspace = 'team_workspace';
}

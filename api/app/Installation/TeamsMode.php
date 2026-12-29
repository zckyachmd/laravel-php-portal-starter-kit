<?php

namespace App\Installation;

enum TeamsMode: string
{
    case SingleWorkspace = 'single_workspace';
    case TeamWorkspace = 'team_workspace';
}

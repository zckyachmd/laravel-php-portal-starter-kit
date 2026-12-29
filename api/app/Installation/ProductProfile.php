<?php

namespace App\Installation;

final class ProductProfile
{
    // A derived product chooses this in source before its first installation.
    public const TEAMS_MODE = TeamsMode::TeamWorkspace;

    public const SCHEMA_CONTRACT = 1;
}

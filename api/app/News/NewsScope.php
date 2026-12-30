<?php

namespace App\News;

enum NewsScope: string
{
    case Global = 'global';
    case Teams = 'teams';
}

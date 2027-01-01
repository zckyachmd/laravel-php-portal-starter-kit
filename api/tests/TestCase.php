<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    // Native RefreshDatabase seeds required deployment defaults only.
    protected $seed = true;
}

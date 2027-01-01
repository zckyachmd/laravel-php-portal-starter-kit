<?php

namespace Tests;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use RuntimeException;

trait CommittedMailDatabase
{
    /** Mail jobs claim durable intents outside any test transaction. */
    public function setUpCommittedMailDatabase(): void
    {
        config(['database.connections.committed_mail_test' => [
            'driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true,
        ]]);
        DB::setDefaultConnection('committed_mail_test');
        if (Artisan::call('migrate', ['--force' => true, '--seed' => true]) !== 0) {
            throw new RuntimeException('Could not migrate and seed isolated committed mail fixture.');
        }
        $this->beforeApplicationDestroyed(fn () => DB::purge('committed_mail_test'));
    }
}

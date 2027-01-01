<?php

namespace App\Services\Installation;

use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Portable canonical schema checks; Blueprint has no portable CHECK API. */
final class SchemaChecks
{
    public static function strictCheck(string $table, string $name, string $predicate): void
    {
        $driver = DB::connection()->getDriverName();
        if ($driver === 'pgsql') {
            $expression = str_replace('{row}', '', $predicate);
            DB::statement("ALTER TABLE {$table} ADD CONSTRAINT {$name} CHECK (({$expression}) IS TRUE)");
        } elseif ($driver === 'sqlite') {
            $expression = str_replace('{row}', 'NEW.', $predicate);
            foreach (['INSERT', 'UPDATE'] as $operation) {
                $trigger = $name.'_'.strtolower($operation);
                DB::unprepared("CREATE TRIGGER {$trigger} BEFORE {$operation} ON {$table} FOR EACH ROW WHEN NOT COALESCE(({$expression}), 0) BEGIN SELECT RAISE(ABORT, '{$name}'); END");
            }
        } else {
            throw new RuntimeException('Chat foundation requires a verified database constraint implementation.');
        }
    }

    public static function shapeCheck(string $table, string $expression): void
    {
        if (DB::getDriverName() === 'pgsql') {
            $condition = str_replace('{row}', '', $expression);
            DB::statement("ALTER TABLE $table ADD CONSTRAINT {$table}_shape CHECK ($condition)");

            return;
        }
        $condition = str_replace('{row}', 'NEW.', $expression);
        foreach (['INSERT', 'UPDATE'] as $event) {
            DB::statement("CREATE TRIGGER {$table}_shape_$event BEFORE $event ON $table WHEN NOT ($condition) BEGIN SELECT RAISE(ABORT, 'Invalid row shape'); END");
        }
    }
}

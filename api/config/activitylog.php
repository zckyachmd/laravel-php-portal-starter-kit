<?php

use App\Models\Activity;
use App\Services\Audit\PreserveActivityLog;
use Spatie\Activitylog\Actions\LogActivityAction;

return [

    /*
    |--------------------------------------------------------------------------
    | Activity Log Recording
    |--------------------------------------------------------------------------
    |
    | Use the application Activity model and write synchronously. Do not
    | buffer security/audit events beyond the transaction boundary.
    |
    */

    'enabled' => true,
    'activity_model' => Activity::class,
    'buffer' => ['enabled' => false],

    /*
    |--------------------------------------------------------------------------
    | Audit Retention Actions
    |--------------------------------------------------------------------------
    |
    | The explicit cleanup action preserves the protected audit record.
    | Lifecycle and retention are owned by application audit policy, not
    | an indiscriminate package cleanup schedule.
    |
    */

    'actions' => [
        'log_activity' => LogActivityAction::class,
        'clean_log' => PreserveActivityLog::class,
    ],

];

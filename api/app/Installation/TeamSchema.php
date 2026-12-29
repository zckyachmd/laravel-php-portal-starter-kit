<?php

namespace App\Installation;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

final class TeamSchema
{
    public const TABLES = ['teams', 'team_memberships', 'team_roles', 'team_role_assignments'];

    public static function create(): void
    {
        Schema::create('teams', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->boolean('active')->default(true);
            $table->timestamps();
        });
        Schema::create('team_memberships', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->boolean('active')->default(true);
            $table->boolean('team_admin')->default(false);
            $table->unique(['team_id', 'user_id']);
            $table->unique(['team_id', 'id']);
            $table->timestamps();
        });
        Schema::create('team_roles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
            $table->string('name');
            $table->boolean('active')->default(true);
            $table->unique(['team_id', 'name']);
            $table->unique(['team_id', 'id']);
            $table->timestamps();
        });
        Schema::create('team_role_assignments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('team_id');
            $table->uuid('membership_id');
            $table->uuid('team_role_id');
            $table->foreign(['team_id', 'membership_id'])->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
            $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            $table->unique(['team_id', 'membership_id', 'team_role_id'], 'team_role_assignment_unique');
            $table->timestamps();
        });
    }
}

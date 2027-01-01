<?php

namespace App\Services\Installation;

use App\Enums\Installation\TeamsMode;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

/** Verify canonical relational constraints at installation/deployment readiness. */
final class CanonicalSchema
{
    public const TEAM_TABLES = ['teams', 'team_memberships', 'team_roles', 'team_role_assignments',
        'team_role_permissions', 'team_join_codes', 'team_join_redemptions', 'chat_default_channels',
        'chat_space_notice_sources', 'announcement_teams'];

    public static function verify(TeamsMode $mode): void
    {
        foreach (self::TEAM_TABLES as $table) {
            throw_unless(Schema::hasTable($table) === ($mode === TeamsMode::TeamWorkspace), RuntimeException::class, 'Installation team schema does not match the product source.');
        }
        throw_if(Schema::hasTable('chat_space_visibility')
            || Schema::hasColumn('chat_spaces', 'visibility') !== ($mode === TeamsMode::TeamWorkspace), RuntimeException::class, 'Chat visibility schema does not match the installation profile.');
        if ($mode === TeamsMode::TeamWorkspace) {
            $column = collect(Schema::getColumns('chat_spaces'))->firstWhere('name', 'visibility');
            throw_unless(is_array($column) && $column['nullable'] && $column['default'] === null,
                RuntimeException::class, 'Chat visibility requires an unclassified NULL default.');
        }
        foreach (['chat_participants', 'chat_messages', 'chat_message_operations', 'chat_mentions', 'chat_notice_sources', 'chat_conversation_mentions'] as $legacyTable) {
            throw_if(Schema::hasTable($legacyTable), RuntimeException::class, 'Chat conversation schema belongs to a previous canonical installation.');
        }
        throw_if(Schema::hasTable('setting_revisions') || Schema::hasTable('navigation_settings') || Schema::hasTable('installation_profiles'),
            RuntimeException::class, 'Settings or installation schema belongs to a previous canonical installation.');
        $required = [
            'settings_revisions' => ['domain', 'version', 'recovery_epoch', 'invitation_epoch', 'updated_at'],
            'chat_conversation_participants' => ['id', 'conversation_id'],
            'chat_conversation_messages' => ['id', 'conversation_id', 'author_participant_id'],
            'chat_conversation_message_operations' => ['conversation_id', 'message_id', 'author_participant_id'],
            'chat_conversation_notice_sources' => ['conversation_id', 'message_id', 'notice_id'],
            'user_profile_media' => ['user_id', 'avatar_revision', 'avatar_image', 'avatar_created_at', 'avatar_updated_at',
                'cover_revision', 'cover_image', 'cover_template', 'cover_created_at', 'cover_updated_at'],
            'user_preferences' => ['user_id', 'locale', 'timezone', 'appearance', 'created_at', 'updated_at', 'personal_present',
                'notice_version', 'news_email_version', 'export_push_enabled', 'news_push_enabled', 'chat_push_enabled',
                'news_email_enabled', 'notice_created_at', 'notice_updated_at'],
            'roles' => ['id', 'name_key', 'description', 'system_kind', 'archived_at', 'version', 'definition_version'],
            'announcements' => ['id', 'publish_generation', 'schedule_state', 'schedule_scheduled_at', 'schedule_timezone',
                'schedule_actor_user_id', 'schedule_workspace_team_id', 'schedule_actor_access_revision', 'schedule_policy_version',
                'schedule_scheduled_revision', 'schedule_failure_code', 'schedule_created_at', 'schedule_updated_at'],
            'announcement_recipients' => ['announcement_id', 'publish_generation', 'user_id', 'recorded_at', 'snapshot',
                'first_read_at', 'inbox_created', 'push_state', 'push_updated_at'],
            'announcement_notice_sources' => ['announcement_id', 'publish_generation', 'user_id', 'snapshot'],
            'announcement_email_sources' => ['announcement_id', 'publish_generation', 'user_id', 'snapshot'],
            'operation_exports' => ['id', 'projection', 'announcement_id', 'publish_generation', 'actor_access_revision'],
        ];
        foreach ($required as $table => $columns) {
            throw_unless(Schema::hasColumns($table, $columns), RuntimeException::class, 'Incomplete schema: '.$table);
        }

        throw_unless(Schema::hasIndex('settings', ['group', 'name'], 'unique')
            && Schema::hasIndex('settings_revisions', ['domain'], 'primary'), RuntimeException::class, 'Missing settings authority index.');
        self::verifyRoleProtection();
        $snapshot = ['announcement_id', 'publish_generation', 'user_id', 'snapshot'];
        throw_unless(Schema::hasIndex('roles', ['name_key'], 'unique')
            && Schema::hasIndex('roles', ['system_kind'], 'unique')
            && Schema::hasIndex('announcements', ['schedule_state', 'schedule_scheduled_at', 'id', 'schedule_scheduled_revision'])
            && Schema::hasIndex('announcement_recipients', ['announcement_id', 'publish_generation', 'first_read_at', 'user_id'])
            && Schema::hasIndex('announcement_recipients', $snapshot, 'unique'), RuntimeException::class, 'Missing consolidation index.');
        foreach (['announcement_notice_sources', 'announcement_email_sources'] as $table) {
            self::verifyForeignKey($table, $snapshot, 'announcement_recipients', $snapshot, 'cascade');
        }
        self::verifyForeignKey('announcements', ['schedule_actor_user_id'], 'users', ['id'], 'restrict');
        self::verifyForeignKey('operation_exports', ['announcement_id', 'publish_generation'], 'announcements', ['id', 'publish_generation'], 'cascade');
        foreach (['user_profile_media', 'user_preferences'] as $table) {
            self::verifyForeignKey($table, ['user_id'], 'users', ['id'], 'cascade');
        }
    }

    /** @param list<string> $columns @param list<string> $references */
    private static function verifyForeignKey(string $table, array $columns, string $parent, array $references, string $delete): void
    {
        foreach (Schema::getForeignKeys($table) as $key) {
            if ($key['columns'] === $columns && $key['foreign_table'] === $parent
                && $key['foreign_columns'] === $references && $key['on_delete'] === $delete) {
                return;
            }
        }
        throw new RuntimeException('Missing consolidation foreign key: '.$table);
    }

    private static function verifyRoleProtection(): void
    {
        $triggers = match (DB::getDriverName()) {
            'pgsql' => DB::table('pg_catalog.pg_trigger')->useWritePdo()->whereRaw("tgrelid = 'roles'::regclass")->whereIn('tgenabled', ['O', 'A'])->pluck('tgname')->all(),
            'sqlite' => DB::table('sqlite_master')->useWritePdo()->where('type', 'trigger')->where('tbl_name', 'roles')->pluck('name')->all(),
            default => throw new RuntimeException('Unsupported database.'),
        };
        throw_unless(array_diff(['protect_defined_role_delete', 'protect_defined_role_update'], $triggers) === [], RuntimeException::class, 'Missing role protection.');
    }
}

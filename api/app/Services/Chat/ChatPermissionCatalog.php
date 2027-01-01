<?php

namespace App\Services\Chat;

use App\Enums\Installation\TeamsMode;

/**
 * Product permission definitions. Runtime availability is restricted to registered
 * application and scoped keys; reserved oversight definitions are not registered.
 */
final class ChatPermissionCatalog
{
    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function global(TeamsMode $mode): array
    {
        $entries = [
            'settings.chat.view' => ['View chat settings', 'Lihat pengaturan chat', 'settings', []],
            'settings.chat.manage' => ['Manage chat settings', 'Kelola pengaturan chat', 'settings', ['settings.chat.view']],
            'settings.chat.activate' => ['Activate chat module', 'Aktifkan modul chat', 'settings', ['settings.chat.manage']],
            'settings.chat.oversight.manage' => ['Manage chat oversight policy', 'Kelola kebijakan pengawasan chat', 'settings', ['settings.chat.manage', 'settings.chat.activate']],
            'chat.oversight.metadata' => ['View chat oversight metadata', 'Lihat metadata pengawasan chat', 'chat', []],
            'chat.oversight.content' => ['Review chat content', 'Tinjau isi chat', 'chat', ['chat.oversight.metadata']],
        ];
        if ($mode === TeamsMode::SingleWorkspace) {
            $entries += [
                'chat.view' => ['View own conversations', 'Lihat percakapan sendiri', 'chat', []],
                'chat.send' => ['Send chat messages', 'Kirim pesan chat', 'chat', ['chat.view']],
                'chat.dm.create' => ['Start direct messages', 'Mulai pesan langsung', 'chat', ['chat.send']],
            ];
        } else {
            $entries += [
                'teams.chat.view' => ['Delegate team chat view', 'Delegasikan izin lihat chat tim', 'chat', ['teams.view']],
                'teams.chat.send' => ['Delegate team chat send', 'Delegasikan izin kirim chat tim', 'chat', ['teams.chat.view']],
                'teams.chat.dm.create' => ['Delegate team direct messages', 'Delegasikan izin pesan langsung tim', 'chat', ['teams.chat.send']],
                ...self::spaceDelegates(),
            ];
        }

        $result = [];
        foreach ($entries as $key => [$en, $id, $group, $requires]) {
            $result[$key] = ['label_en' => $en, 'label_id' => $id, 'group' => $group, 'requires' => $requires];
        }

        return $result;
    }

    /** @return array<string,array{label_en:string,label_id:string,requires:list<string>,delegate:string}> */
    public static function team(TeamsMode $mode): array
    {
        if ($mode !== TeamsMode::TeamWorkspace) {
            return [];
        }

        return [
            'team.chat.view' => ['label_en' => 'View own team conversations', 'label_id' => 'Lihat percakapan tim sendiri', 'requires' => [], 'delegate' => 'teams.chat.view'],
            'team.chat.send' => ['label_en' => 'Send team chat messages', 'label_id' => 'Kirim pesan chat tim', 'requires' => ['team.chat.view'], 'delegate' => 'teams.chat.send'],
            'team.chat.dm.create' => ['label_en' => 'Start team direct messages', 'label_id' => 'Mulai pesan langsung tim', 'requires' => ['team.chat.send'], 'delegate' => 'teams.chat.dm.create'],
            ...self::spaceTeamDefinitions(),
        ];
    }

    private static function spaceDelegates(): array
    {
        $entries = [];
        foreach (['channels' => ['channels', 'channel'], 'groups' => ['private groups', 'grup privat']] as $kind => [$en, $id]) {
            $prefix = 'teams.chat.'.$kind.'.';
            foreach (['view' => ['View', 'Lihat', ['teams.chat.view']], 'send' => ['Send', 'Kirim', [$prefix.'view', 'teams.chat.send']], 'create' => ['Create', 'Buat', [$prefix.'send']], 'manage' => ['Manage', 'Kelola', [$prefix.'view']]] as $action => [$verb, $verbId, $requires]) {
                $entries[$prefix.$action] = ['Delegate '.$verb.' '.$en, 'Delegasikan '.$verbId.' '.$id, 'chat', $requires];
            }
        }

        return $entries;
    }

    private static function spaceTeamDefinitions(): array
    {
        $entries = [];
        foreach (['channels' => ['channels', 'channel'], 'groups' => ['private groups', 'grup privat']] as $kind => [$en, $id]) {
            $prefix = 'team.chat.'.$kind.'.';
            foreach (['view' => ['View', 'Lihat', ['team.chat.view']], 'send' => ['Send', 'Kirim', [$prefix.'view', 'team.chat.send']], 'create' => ['Create', 'Buat', [$prefix.'send']], 'manage' => ['Manage', 'Kelola', [$prefix.'view']]] as $action => [$verb, $verbId, $requires]) {
                $entries[$prefix.$action] = ['label_en' => $verb.' '.$en, 'label_id' => $verbId.' '.$id, 'requires' => $requires, 'delegate' => 'teams.chat.'.$kind.'.'.$action];
            }
        }

        return $entries;
    }
}

<?php

namespace App\Chat;

use App\Installation\TeamsMode;

/**
 * Reserved contract, not part of the runtime permission catalogue or bootstrap.
 * Activation requires explicit grant separation and a reviewed catalogue migration.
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
                'teams.chat.channels.manage' => ['Delegate channel administration', 'Delegasikan pengelolaan channel', 'chat', ['teams.chat.view']],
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
            'team.chat.channels.manage' => ['label_en' => 'Manage private channel memberships', 'label_id' => 'Kelola keanggotaan channel privat', 'requires' => ['team.chat.view'], 'delegate' => 'teams.chat.channels.manage'],
        ];
    }
}

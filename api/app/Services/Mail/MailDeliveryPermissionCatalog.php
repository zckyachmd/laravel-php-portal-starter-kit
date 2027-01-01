<?php

namespace App\Services\Mail;

use Illuminate\Support\Facades\DB;

final class MailDeliveryPermissionCatalog
{
    public const VIEW = 'mail-delivery.view';

    public const DETAIL = 'mail-delivery.detail';

    public const REVEAL = 'mail-delivery.recipient.reveal';

    public const BCC = 'mail-delivery.bcc.view';

    public const RETRY = 'mail-delivery.retry';

    public const RESEND = 'mail-delivery.resend';

    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function definitions(): array
    {
        $entries = [
            self::VIEW => ['View email delivery', 'Lihat pengiriman email', []],
            self::DETAIL => ['View delivery details and preview', 'Lihat detail dan pratinjau email', [self::VIEW]],
            self::REVEAL => ['Reveal an individual email recipient', 'Lihat alamat penerima email', [self::DETAIL, self::VIEW]],
            self::BCC => ['View private BCC recipients', 'Lihat penerima BCC pribadi', [self::DETAIL, self::VIEW]],
            self::RETRY => ['Retry eligible failed email', 'Ulangi email gagal yang memenuhi syarat', [self::DETAIL, self::VIEW]],
            self::RESEND => ['Resend eligible email', 'Kirim ulang email yang memenuhi syarat', [self::DETAIL, self::VIEW]],
        ];
        $result = [];
        foreach ($entries as $key => [$en, $id, $requires]) {
            $result[$key] = ['label_en' => $en, 'label_id' => $id, 'group' => 'operations', 'requires' => $requires];
        }

        return $result;
    }

    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function registered(): array
    {
        $definitions = self::definitions();
        $keys = DB::table('permissions')->useWritePdo()->where('guard_name', 'web')->whereIn('name', array_keys($definitions))->pluck('name')->all();

        return array_intersect_key($definitions, array_flip($keys));
    }
}

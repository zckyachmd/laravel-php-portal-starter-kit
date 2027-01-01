<?php

namespace App\Services\Mail;

use App\Models\MailDelivery;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class MailDeliveryPreview
{
    public function capture(string $id, MessageSending $event): void
    {
        $row = MailDelivery::query()->whereKey($id)->where('state', 'processing')->first(['source']);
        if ($row === null) {
            throw new RuntimeException('A claimed mail delivery intent is required.');
        }
        $data = $event->data;
        if (($data['portal_delivery_source'] ?? null) !== $row->source) {
            throw new RuntimeException('Mail delivery template changed.');
        }

        // Only the code-owned Portal Blade template and bounded structured view data can create a snapshot.
        // Never capture the original HTML body, raw header or action URL from the actual message.
        $view = [];
        foreach (['appName', 'locale', 'title', 'body', 'guidance', 'fallback', 'copyright'] as $key) {
            $value = $data[$key] ?? null;
            if (! is_string($value) || strlen($value) > 2048) {
                throw new RuntimeException('Mail delivery preview is unavailable.');
            }
            $view[$key] = $value;
        }
        foreach (['action', 'expiry'] as $key) {
            $value = $data[$key] ?? null;
            if ($value !== null && (! is_string($value) || strlen($value) > 2048)) {
                throw new RuntimeException('Mail delivery preview is unavailable.');
            }
            $view[$key] = $value;
        }
        if (! in_array($view['locale'], ['en', 'id'], true)) {
            throw new RuntimeException('Mail delivery preview is unavailable.');
        }
        $view['actionUrl'] = $view['action'] === null ? null
            : ($view['locale'] === 'id' ? '[Tautan pribadi disembunyikan]' : '[Private link hidden]');
        $logo = $data['logoBytes'] ?? null;
        $view['logoBytes'] = null;
        $view['previewLogo'] = null;
        if (is_string($logo) && strlen($logo) <= 262144 && ($size = @getimagesizefromstring($logo)) !== false
            && $size[0] === $size[1] && in_array($size[0], [72, 256], true) && $size[2] === IMAGETYPE_PNG) {
            $view['logoBytes'] = $logo;
            $view['previewLogo'] = 'data:image/png;base64,'.base64_encode($logo);
        }
        $view['previewMode'] = true;
        $html = view('mail.portal', $view)->render();
        $text = view('mail.portal-text', $view)->render();
        $subject = $event->message->getSubject();
        if (! is_string($subject) || strlen($subject) > 255 || strlen($html) > 400000 || strlen($text) > 16000) {
            throw new RuntimeException('Mail delivery preview is unavailable.');
        }
        $htmlTemplate = hash_file('sha256', resource_path('views/mail/portal.blade.php'));
        $textTemplate = hash_file('sha256', resource_path('views/mail/portal-text.blade.php'));
        if (! is_string($htmlTemplate) || ! is_string($textTemplate)) {
            throw new RuntimeException('Mail delivery preview is unavailable.');
        }
        $version = hash('sha256', $htmlTemplate.$textTemplate);
        $updated = DB::table('mail_deliveries')->where('id', $id)->where('state', 'processing')->update([
            'subject' => $subject,
            'preview_html' => Crypt::encryptString($html),
            'preview_text' => Crypt::encryptString($text),
            'template_hash' => $version,
        ]);
        if ($updated !== 1) {
            throw new RuntimeException('Mail delivery intent is no longer active.');
        }
    }
}

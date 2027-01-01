/** Both workers render the same fixed, lockscreen-safe categories. Payloads never carry presentation text or private references. */
export function notificationWorkerSource(): string {
  const content = {
    security: {
      en: [
        'Portal · Account security update',
        'Open Portal to review account security.',
      ],
      id: [
        'Portal · Pembaruan keamanan akun',
        'Buka Portal untuk meninjau keamanan akun.',
      ],
    },
    export: {
      en: ['Portal · Export ready', 'Open Portal to download your export.'],
      id: ['Portal · Ekspor siap', 'Buka Portal untuk mengunduh ekspor Anda.'],
    },
    announcement: {
      en: [
        'Portal · New announcement',
        'Open Portal to read the announcement.',
      ],
      id: ['Portal · Pengumuman baru', 'Buka Portal untuk membaca pengumuman.'],
    },
    chat: {
      en: ['Portal · New chat message', 'Open Portal to review Chat.'],
      id: ['Portal · Pesan chat baru', 'Buka Portal untuk melihat Chat.'],
    },
    test: {
      en: [
        'Portal · Test notification',
        'This is a Web Push test from Portal.',
      ],
      id: [
        'Portal · Notifikasi uji coba',
        'Ini adalah uji Web Push dari Portal.',
      ],
    },
  }
  return `
const NOTICE_CONTENT = ${JSON.stringify(content)};
const validNoticeKind = value => typeof value === 'string' && Object.prototype.hasOwnProperty.call(NOTICE_CONTENT, value);
function notificationPresentation(data) {
  const neutral = {title:'Portal', body:'You have a new notification. Open Portal to review.', tag:'portal-notices', kind:null, lang:'en'};
  if (!data || typeof data !== 'object' || Array.isArray(data)) return neutral;
  const keys = Object.keys(data).sort().join(',');
  if (data.version === 2 && keys === 'kind,locale,version' && validNoticeKind(data.kind) && (data.locale === 'en' || data.locale === 'id')) {
    const [title, body] = NOTICE_CONTENT[data.kind][data.locale];
    return {title, body, tag:'portal-' + data.kind, kind:data.kind, lang:data.locale};
  }
  // An old provider payload can still display without exposing any extra fields.
  if (data.version === 1 && keys === 'kind,version') {
    if (data.kind === 'test') return { ...neutral, title:'Portal · Test notification', body:'This is a Web Push test from Portal.', tag:'portal-test' };
    if (data.kind === 'chat') return { ...neutral, body:'You have a new chat message. Open Portal to review.', tag:'portal-chat' };
  }
  return neutral;
}
self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch {}
  const copy = notificationPresentation(data);
  event.waitUntil(self.registration.showNotification(copy.title, {
    body: copy.body,
    icon: new URL(BASE + 'pwa-192.png', self.location.origin).href,
    tag: copy.tag,
    lang: copy.lang,
    ...(copy.kind ? { data: { kind: copy.kind } } : {}),
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data;
  const kind = data && typeof data === 'object' && Object.keys(data).length === 1 && validNoticeKind(data.kind) ? data.kind : null;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const local = windows.filter(client => {
      const url = new URL(client.url);
      return url.origin === self.location.origin && url.pathname.startsWith(BASE);
    });
    const client = local.find(window => window.focused) || local[0];
    if (client) {
      await client.focus();
      if (kind) client.postMessage?.({type:'portal-notification-open',kind});
      return;
    }
    const destination = new URL(BASE, self.location.origin);
    if (kind) destination.hash = 'portal-notification=' + kind;
    await self.clients.openWindow(destination.href);
  })());
});
`
}

# Notification content and delivery

## Existing event scope

The registered account notice types are: five security events, export ready, announcement published, Chat message and device test. It does not add access-request, invitation, team-change or failed-export event producers. Local interactive feedback may still exist without a durable notice; do not invent delivery or history for an unsupported event.

## Semantic content

Use the stable event/operation identity, registered semantic type/category, outcome/severity, concise title and the detail needed to act. Resolve display subject, current action, occurrence time and expiry from authorized sources. Dates are UTC in API responses and displayed with the account timezone. The account UI renders the existing type through a shared bilingual registry; trusted local operations may supply the known source feature. The registry is presentation, never authorization.

- Ready export: registered feature (`logs.activity`, `logs.audit`, `teams.activity`, `teams.audit`, `announcements.readers`), CSV/XLSX, expiry and download action. Show feature/format only while the current actor can access the ready artifact; when revoked/expired, use the neutral unavailable/expired state. Do not expose scope names, filter data, file contents, old private titles or raw identifiers.
- Announcement: current authorized title (plain, bounded), original Global/Team publication scope and expiry. Do not infer publication scope from the workspace used to navigate. Revalidate the exact publication when opening.
- Security: explain the actual changed factor/password/recovery state and appropriate review action. Never show passwords, tokens, recovery codes or administrator reasons in an alert. Revocation may invalidate the browser registration; the required durable notice is still available to a newly authenticated eligible account.
- Chat: unread count and list are separate from the general bell; the foreground alert opens a currently authorized room and never includes message body.
- Test: distinguish queued, provider accepted (not displayed), unavailable and expired. Use actual provider status, not invented success.

Use the existing flat clickable row and shared Sonner presentation. No redundant row buttons, no automatic destructive action. A request toast may be replaced by a terminal result via its operation ID; durable readiness events use unique notice IDs. Do not replay historical backlog on hydration or reconnect. A failed/unavailable action must not present itself as successful.

## Native Web Push

The provider-facing V2 envelope is exactly `{version:2,kind,locale}` with kind in `security|export|announcement|chat|test` and locale in `en|id`. Locale uses effective account preference, falling back to English if unavailable. The shared dev/production worker maps known categories to fixed copy. Unknown/malformed/extra fields fall back to the neutral notice; old V1 test/chat copy has no privileged destination.

Examples: “Portal · Account security update” / “Open Portal to review account security”; “Portal · Export ready” / “Open Portal to download your export”; “Portal · New announcement” / “Open Portal to read the announcement”; “Portal · New chat message” / “Open Portal to review Chat”; “Portal · Test notification” / “This is a Web Push test from Portal.” All five have Indonesian equivalents. No private subject, names, emails, message bodies, filenames, source IDs, action URLs or credentials enter the payload or lockscreen. A separate fixed topic/tag per category prevents cross-category replacement; repeated events remain available through their authorized in-app destination rather than promising one banner per event.

Click sends only the allowlisted category to an existing same-origin application window or opens the application root with a fixed category fragment. The authenticated shell consumes this hint, opens its own bell or current authorized Chat index, and independently checks current session, scope and destination. Never navigate to a raw URL or protected record supplied by a push. An old/uncontrolled application may only focus/open its root; a sign-in requirement can supersede the category hint. Browser/OS display remains separate from provider acceptance, and no silent user-visible push suppression is claimed.

## Foreground receipt arbitration

Chat and notified announcements use the existing authenticated WebSocket invalidation only as a neutral signal. A focused, visible, currently admitted client resolves the recent exact unread candidates through the private foreground endpoint; a silent baseline on mount, refocus and reconnect prevents replay. A fresh claim competes atomically for the exact notice and session with other tabs and native delivery. Only the claim winner may show Sonner. A currently visible Chat room claims the same delivery without adding a toast; its message itself is the feedback. Chat unread is still independent of the bell and no foreground claim marks a message read.

The private in-app announcement title is shown only from currently authorized presentation; native remains category-only. The native grace period allows the current foreground client to win; a background device, disconnected client or lost arbitration follows existing eligible native delivery. No service worker silently suppresses a received user-visible push. Focus or connectivity can change while a claim response is in flight; durable unread remains available, and the client does not replay a suppressed or ambiguous claim. This is best-effort channel arbitration, not a guarantee of OS display.

## Policy and verification

Account security and ready exports (including eligible Announcement reader exports) have required in-app delivery; browser push follows enrolled eligible device and existing category/policy consent. Announcements require a publisher notification decision; their optional browser/email choices remain separate. Chat browser consent is separate from launcher unread. No newly enabled device can revive older queued optional delivery, and no alert grants access.

Before activation, verify Teams ON/OFF, expiry/revocation, exact authorized export feature and original publication scope, EN/ID native rendering, malformed and extra payload fields, fixed category clicks in current account/current workspace, consent opt-out and required non-Chat alerts. Verify actual native delivery on a real browser, not just mocked provider acceptance or Sonner. Before activation, separately certify the real foreground and background cases for both Chat and announcements, including same-session multiple tabs, current-room silence and no duplicate native/Sonner for a successful claim.

# Optional add-ons

See [fresh installation defaults](DEVELOPMENT.md#fresh-installation-news-and-chat-defaults) for empty databases. For existing installations, review the migration ledger, permissions and activation separately.

## Existing installations

Apply pending migrations using the [upgrade procedure](DEVELOPMENT.md#runtime-settings-and-upgrades). Check both installation modes and preserve current grants and settings. Register permissions and enable each module separately.

## Permissions

`app:chat:register-permissions --confirm` registers supported definitions only while the reviewed installation/profile/schema is ready and Chat is OFF. Common application settings: `settings.chat.view`, `settings.chat.manage`, `settings.chat.activate`. Teams ON adds `teams.chat.view`, `teams.chat.send`, `teams.chat.dm.create` (delegation, not direct access). Teams OFF adds `chat.view`, `chat.send`, `chat.dm.create`. Team-owned role keys in Teams ON: `team.chat.view`, `team.chat.send`, `team.chat.dm.create`. Unimplemented channel and oversight definitions remain reserved, unregistered and not granted.

`app:news:register-permissions --confirm` registers only `settings.announcements.view`, `settings.announcements.manage`, `settings.announcements.activate`, `announcements.view`, `announcements.manage`, `announcements.publish`, `announcements.archive`, `announcements.delivery.view`. Teams ON scope role keys: `team.announcements.view`, `team.announcements.manage`, `team.announcements.publish`, `team.announcements.archive`, `team.announcements.delivery.view`. Team Admin can assign eligible existing roles in their team; the protected role/definition and delegation checks still govern role definitions. Team publication requires exact current team membership, administrative flag and corresponding permission; application/global permission never implies cross-team membership.

For the **existing protected role only**, an explicit interactive deployment review can request an exact current role ID, single assigned user ID, role version, `grant` or `revoke`, and individual allowed keys using `app:addons:review-protected-permissions`. No wildcard, broad default grant, automatic Super Admin reconciliation, role creation or module activation. Validate current dependency closure, visible exact list, metadata audit and access revision; ask operator approval of the particular IDs/versions/keys before invocation. Normal non-protected application and team role definitions use the reviewed current role management UI; no Team Admin role-definition authority is added.

## Chat key provisioning (separate operator approval)

`PORTAL_CHAT_KEY_FILE` is a path only, no default. Use an absolute canonical regular non-symlink file outside application/source/repository with owner-only permissions (0600/0400) and exclusive runtime owner access. The bounded JSON ring is `{namespace, active_key_version, keys}`. Use an independent deployment secret source; no key via APP_KEY, logs, UI, repo, command output or API. Provision/verify a secure backup, restore and rotation runbook before actual encryption deployment; old key versions remain available only as required for retained content. Do not print any key values. Missing/malformed/unreachable key fails closed, Chat remains unavailable even when permission definitions exist. TLS in production is still required; application-managed encrypted-at-rest content is not end-to-end encryption.

## Verification

- News: authorized global/current-team feed/dashboard, scoped management, actual search/pagination and audience selection, immutable publish scope, update/archive, exact review/proof, owned inbox/read state, real optional browser push with consent, scoped neutral realtime invalidation, delivery summary from durable aggregate receipt. Provider acceptance means accepted by provider, not device display. Unknown/missing outcomes are not invented or automatically retried. No optional email until a real adapter exists.
- Chat: supported direct conversations only, Teams ON current team and Teams OFF application scope. Exact participant authorizations, bounded text formatting, encrypted-at-rest body, edit/delete and admission checks. Channels, oversight/content viewing, actual notification fanout and dedicated Chat realtime delivery are not represented as active functions; no semantic expansion from reserved settings/catalog. Foreground polling is the current runtime fallback. No fake unread/typing/receipt claim or external plaintext payload.

Test both modes with synthetic accounts. Check denied access, disabled modules, revoked permissions, fresh proof and responsive layouts.

## Activation and delegation

Modules lists only add-ons returned by the server. Navigation, permissions and activation are independent.

Modules and Settings use the same activation policy. Review the desired state, confirm identity and submit the current policy revision. Enable only when the deployment is ready. Authorized operators can disable an unavailable module.

After a conflict or uncertain response, reload the current state before retrying. Refresh navigation after a successful change.

- Ordinary App Role definitions and explicit assignment use the runtime catalogue, intersecting exact code-owned supported feature definitions with a completely registered adapter. Partial/unregistered add-ons and unimplemented Chat oversight/channels are never offered; role configuration while OFF is permitted, while actual add-on entry remains guarded by policy/readiness/identity.
- Team Roles exist only in immutable Teams ON. Chat team delegation maps to exact `teams.chat.*` application permission; News uses exact corresponding `announcements.*` application permission plus existing Team Role management scope. The normal Team Admin membership action may offer only active roles entirely within the admin's currently held same-team permission set (and existing legacy member-view exception). No Team Admin flag grants Chat/News permission automatically.
- Existing role prerequisites, current delegate checks, actor proof/version, target eligibility, no self-assignment, protected role restrictions, last-admin invariant, audits, revocation revisions and exact admission workflows are retained. The join-code effective-status projection shares the runtime definitions. Registration defaults retain their existing narrow allowlist; no new default/invite grants are made.

## News lifecycle

- Titles allow 1–120 characters. Markdown allows 1–12,000 characters and up to 48,000 bytes. Use HTTPS links and exclude raw HTML and embedded images.
- Review the audience and confirm identity before publishing. Publication fixes the audience and expiry. Edits update content without sending another notification. Archive is final. Archived, expired or disabled items are hidden and delivery stops.
- Select global scope or 1–50 active teams. Check current permissions and enforce one pin across overlapping scopes.
- Notify each eligible recipient once. New members can read current items without replaying old notices. Recheck access and consent before delivery. Provider acceptance confirms handoff only.
- Management supports drafts, review, publication and archive. Reviews expire after five minutes. Team managers can manage only drafts for their own team.
- Settings changes require separate permissions and fresh proof. New expiry and retention defaults apply to future decisions.

## Direct Chat

Use direct conversations in the application scope for Single Workspace or within the current team for Team Workspace. Both participants need current access. Self-messaging and cross-team conversations are blocked.
History loads up to 25 messages per page. A change to access, authentication, Chat policy or account security invalidates the previous admission. Rejoining starts a new history window.
Use the [API contract](../contracts/openapi/v1.yaml) for request fields and status codes. Keep message bodies out of logs, exports and telemetry.

### Editing and deletion

Authors may edit their own current messages within the configured window while the peer remains eligible. When deletion is enabled, authors can remove their own messages before expiry even after peer access ends.

Edits and deletions preserve the original expiry. Deletion removes the body and leaves a marker.

### Retries and retention

Reuse the same operation ID and payload for retries within ten minutes. A different payload conflicts. Refresh history after a retry to see the latest state.

The scheduler removes expired messages and operation records in batches of up to 100 each, even when Chat is disabled. Keep the scheduler running and monitor backlog.

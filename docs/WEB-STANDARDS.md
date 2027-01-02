# Web standards

Follow [Design](../web/DESIGN.md) for visual tokens and shared components. Use the existing shadcn/Radix primitives and accessibility behavior.

## Admission gates

1. Map each candidate to its actual official component API and usage states. Preserve default shadcn behavior and accessible interaction semantics; adapt tokens/density/radius/slots and use scoped composition for product-specific needs only. This is the required development standard, not a request to recreate primitives. See [official component catalog](https://ui.shadcn.com/docs/components/radix/input-group), [Field](https://ui.shadcn.com/docs/components/radix/field), [Combobox](https://ui.shadcn.com/docs/components/radix/combobox), [Input OTP](https://ui.shadcn.com/docs/components/radix/input-otp). No custom duplicate if an approved primitive exists.
2. Render desktop/mobile design specimens; inspect geometry, long labels, focus/touch, edge cases and light/dark. Document coverage, user approval and revisions. Do not equate a generated image with an interaction passing.
3. Only after approval, dry-run registry add; conflict-safe staging, exclusive-create new files, explicit review of any existing file diff. Already adapted button/input/theme/shell must not be overwritten. The verified isolated registry stage resolved 38 new component files + 3 upstream helpers. All were admitted by exclusive create, with zero existing-path collisions. Matching eight dependencies were installed from the existing cache: Base UI combobox, shadcn/react communication, Embla, input-otp, resizable panels, Recharts, Shiki and Vaul. The aggregate offline npm audit reports zero known vulnerabilities. Variant/context/hook utility exports were separated from React component modules to match the existing Button convention and keep Fast Refresh lint clean. The gallery is lazy, development-only; communication loads only on selection and no gallery chunk ships in the production bundle.
4. Implement by family, align shadcn variants with portal tokens and semantic names, preserve framework behavior. Form field and input groups must compose existing primitives and keep target sizes. Use example/gallery with synthetic data only; do not make fixture product routes or pretend API permissions.
5. Browser QA at actual entry points plus risk-based tests, all quality/build gates, proof of no overflow, focus return, keyboard and actual actions. Keep file picker native approval separate. Record verification evidence and do not mark complete when only installed.

## Scroll boundaries

- Nested content regions in page cards, tables and inside a scrollable dialog body use native vertical scroll chaining (`overflow-y-auto overscroll-y-auto`). At the top or bottom, wheel and touch scrolling continues in the nearest scrollable parent; avoid wheel interception or synthetic scroll forwarding.
- Keep the shell viewport and outer dialog, sheet and drawer boundaries contained, so modal backdrop and document scrolling remain locked. Retain intentional containment for independent message panes, popup option lists, date/time wheels and horizontal attachment carousels. A nested content region must not lock its own parent merely because it has a bounded height.
- Keep bounded regions keyboard-operable with a labeled region and focus indicator where needed. Verify both scroll directions at the inner boundaries and that overlays do not scroll the background.

## Table selection policy

Visible-row select-all is explicitly scoped and mixed when some visible rows are selected. Selection count and scope appear in the conditional toolbar, Clear hidden when none, action menu is accessible. Preserve selection across pagination/sorting only in the same filter scope; clear on filter/search dataset changes, disabled during debounce/stale data. Fixture Mark ready/pending actually changes local synthetic rows then clears selection; production endpoint must independently enforce permissions, version/scope and expected row IDs, return partial failure details, and avoid claiming uncommitted/stale success. Destructive actions require a separate confirmation and audit.

## Time precision

- Use independently scrollable and keyboard-operable hour/minute/optional-second wheels with five visible rows; center-aligned selected number, subtle accent, tabular numerals, 32px desktop wheel rows and 44px mobile rows. Keep direct two-digit editing and explicit Apply/Cancel; avoid autofocus or involuntary scroll, and retain reduced-motion behavior.
- Default component precision remains minute (HH:mm), with a field-configurable seconds precision (HH:mm:ss). Use two columns for fixed minute fields and three for seconds fields; optional precision switch only where both formats are allowed. Validate ranges, zero-pad, preserve existing values and draft/cancel state; never silently truncate a seconds-required value. Contracts must declare accepted precision.


## Rules for new and existing pages

- Register a typed, allowlisted validator on the production route in
  `web/src/app/router.tsx`. Use `pageFilterSchema` for simple schemas and
  `usePageRouteState` / `usePageFilters` for controls. Complex composed routes
  can retain their existing validators; do not create another global router
  state library. Use `routeFilterText` and `routeFilterPage` for bounded text
  and positive page numbers. Existing links keep their current query names.
- Prefer `search`, `status`, `sort`, `direction`, `page`, `per_page`,
  `tab`, `from`, `to` on new routes. Prefix by feature when multiple tables
  share the same pathname, e.g. `memberPage`, `teamInvitePage`; this avoids
  accidentally resetting a different tab. Do not rename an established key
  without a deliberate compatibility decision.
- Allowlist enums and sortable fields. Validate opaque UUID or exact positive
  numeric IDs without coercing unsafe integers. Date values use calendar
  YYYY-MM-DD; validate paired windows and the current policy/timezone before
  fetching. Text has the route's length limit; arrays, objects and control
  characters are not valid text. Numeric input decoded by the router can be
  restored to text safely. Keep first-page/default filters omitted when
  writing a new URL. Unknown fields are never read as UI state and are dropped
  on a validated route update. Existing explicitly supplied defaults and
  unknown query keys need not cause an automatic extra navigation on load.
- Update filters and reset their own pagination in **one** route update.
  Changing page preserves filters; changing page size resets page. An
  independent tab or table may retain its own validated filters. Changing
  application/team authority must clear incompatible target/filters; scope
  derives from authorized route/identity, never an untrusted query parameter.
- Text input updates URL immediately using history **replace**; the shared
  `useFilteredQuery` delays remote reads for same-scope bursts and aborts
  superseded queries. This avoids a history entry per character. Deliberate
  tab/filter/sort/page changes use history **push**; canonical correction,
  post-action editor exit, and transient review-flag consumption may replace.
  Clear filters is a deliberate push unless explicitly discarding a transient
  UI state. Preserve scroll where a table remains mounted.
- Prevent late callbacks from changing a newly opened path or a different
  tab/team/reporting scope on the same path. Never reuse prior query data across account,
  authorization revision, team or endpoint. When an explicit target is stale
  or denied, apply the route's existing permission-aware unavailable behavior;
  don't reinterpret it as a different target or broaden access.
- Keep form inputs/drafts, verification codes/passwords, recipient lookup
  text, dialog contents, secret previews, reason fields, destructive
  confirmations, floating windows and unsent messages out of URLs.
  Existing directory search is shareable typed filter context and may appear
  in browser history; do not paste credentials, message bodies, recipient
  addresses or sensitive values into it. Do not add sensitive filters just
  because a form can search them.
- Authentication continuation and one-time recovery/verification links are
  intentional exceptions governed by the existing dedicated validators and
  server contracts. Do not copy them into general page state, telemetry or
  navigation History. Do not put new proof material in an ordinary URL, or
  change the lifetime/consumption behavior of existing auth links through a
  generic normalization layer.

## Production route registry

Names below describe the actual supported query contracts at the time of this
audit, including intentional legacy names. Route path IDs are validated by the
existing route/data boundary. A route without query parameters still has
state, but its local/permission-sensitive controls are deliberately not links.

| Route / scope | URL state | Local / private state and special handling |
| --- | --- | --- |
| `/dashboard` | none | Server-derived dashboard and current scoped summary. |
| `/workspace` | none | Authorized workspace selection. |
| `/teams` | search, status, sort, direction, page | Create/edit/archive forms and confirmation local. |
| `/teams/$teamId`, `/workspace/$teamId` | tab, member (members tab only); memberSearch/Status/Role/Page; teamsSearch/Status/Sort/Direction/Page return context; inviteMode, teamInviteQ/Status/Sort/Direction/Page, joinQ/Status/Sort/Direction/Page, requestPage; analyticsFrom/To/Module; activityLog* and auditLog* namespaces | Team UUID path owns scope; tabs are permission resolved. Forms, invitation secrets, lookup fields and destructive actions remain local. |
| `/users` | tab (users/invitations/requests), user, userQ/Status/Role/Sort/Direction/Page/Size/Columns; inviteTeam/Columns/Q/Status/Sort/Direction/Page; requestPage | User inspector belongs to Directory; inspector tab, sensitive security actions, assign-access form local. Numeric ID exact, never proof. |
| `/roles` | tab (application/team), team, editor (create/edit/duplicate), role, search/status/sort/direction/page | Application role numeric ID, team role UUID; team editor requires exact team. Dirty draft blocked across route changes, content and proof local. |
| `/modules` | search, availability, scope, sort | Enable/disable confirmation and draft local; module scope is a filter, not authorization. |
| `/logs` | tab (activity/audit), search, module, action, outcome, scope, from, to, direction, page, per_page, columns; restricted advanced actor_kind/target_type/event_ref/changed_key | Projected fields and permitted catalogue; row detail and export proof local. Scoped tab variants own names on team route. |
| `/analytics` | from, to, module, scope | Permission-aware scope, valid date pair with policy default; charts and metrics server derived. |
| `/announcements`, `/workspace/$teamId/announcements` | search, audience, unread, id | Reader detail uses exact selected ID; scoped audience enforced by API. |
| `/announcements/manage`, workspace variant | search, status, audience, page | Management details dialog, recipients/readers and proof local. |
| `.../manage/create`, `.../manage/$announcementId/edit`, workspace variants | management return filters; edit also review (publish/schedule) | Editor path retains return context. Review is transient and never itself publishes; consumed with replace. Draft content, proof and scheduling form local. |
| `/chat` | team, conversation, kind (channel/private_group) | Authorized explicit team/conversation; no reinterpreting revoked target. Conversation search and cursor, pending text, typing, floating panels local; no drafts or message content in URL. |
| `/workspace/$teamId/chat` | conversation, kind | Team path owns scope; no console team parameter. |
| `/email-delivery` | search, source, state, from, to, sort, page, per_page | Dialog state/history/preview/recipient filters local; redacted preview and sensitive reveal proof remain private. |
| `/settings/authentication` | tab (mfa/registration/recovery) | Permission-resolved tabs; dirty settings proof and draft local. |
| `/settings/operations` | tab (analytics/logs/exports) | Draft values and proof local. |
| `/settings/application`, `/settings/access-registration`, `/settings/modules/chat`, `/settings/modules/announcements` | none | Settings forms, color preview, scope and proof local. |
| `/account/profile` | email-change (verified/invalid transfer result only) | One-time status only; no email/proof payload. |
| `/account/profile/edit`, `/account/preferences`, `/account/security`, `/account/security/totp`, `/account/security/passkeys/add` | none | Session-owned forms, passwords and factors never URL state. |
| `/guide`, `/help` | topic, q | Public Help allowlists a smaller topic set; restricted topics stay inaccessible. |
| `/`, `/health`, `/invitation`, `/forgot-password`, `/access-required`, `/access-request` | no general filter schema | Authentication/installation boundaries and existing invitation-link contract. |
| `/login`, `/register`, `/two-factor-challenge`, `/passkey-challenge`, `/required-password`, `/mfa-enrollment`, `/mfa-recovery`, `/reset-password`, `/verify-email` | existing dedicated security continuation/verification validators | Intentional exception: preserve valid proof links; no general filter treatment. |
| Development-only `/preview/*` | specimen-owned state | Not a production URL contract. |

### Verification checklist

For each added or modified route: open a deep link with valid, unknown, invalid
and duplicate-shaped fields; refresh; choose a filter from a later page; check
page reset; change page and verify filters persist; type multiple characters
and verify no extra history steps; make a deliberate filter change and use
Back/Forward; switch permitted team/role and ensure stale filters or results
cannot leak from the previous authority. Check dirty-form discard guards and
permissions separately. Add unit cases for normalization and use an isolated
browser/fixture for representative route families. Never test auth links using
real private tokens.

This audit normalizes route text and numeric page parsing across shared
directory families, preserves Announcements text truncation and Logs
code-point limits, and corrects Email Delivery and Announcements history behavior; Clear filters remains a deliberate navigation even when only text was set. It intentionally
does not rewrite all legacy names, deep-link auth contracts, user-specific
dialog tabs or private UI state as URL parameters. Any new module or query key
must update this registry and corresponding focused tests.

## Guide content

## An article must answer

- **What and why:** name the feature and its purpose, the problem it solves, and the distinction from related features. Define unfamiliar terms at the point of use.
- **Who and where:** identify the actor, current scope, and exact available menu/page/tab names; distinguish read-only from management actions. Explain prerequisites, protected cases, and the relevant authority without exposing restricted data.
- **How and impact:** give only the useful steps or decisions. Explain the expected result, who or what changes, what does not change, and consequential outcomes, including access loss, expiry, irreversibility, and security/recovery boundaries where relevant.
- **What next:** link to the genuinely relevant Guide topic or direct the reader to an appropriate support path. An example should explain a plausible choice, not introduce a nonexistent control or fabricated result.

A Guide article is more than a walkthrough. Choose purposeful structure: concept/definition pairs for related terms, decision choices for different intentions, numbered steps when order matters, a concrete scenario for interpretation, and an impact callout for meaningful consequences. Do not repeat the same generic “What to do” card on every page. Keep paragraphs short and specific, use real feature terminology, and prioritize useful information over decorative screenshots or icons.

## Scope, language and evidence

1. Verify the exact current implementation before writing: UI labels/navigation, product installation Teams ON/OFF, permission definitions and API behavior, state changes, and existing tests. The source contract controls; do not imply a proposal, disabled add-on, unapproved feature or demo fixture is available.
2. Keep Teams ON team membership, current team context, team roles and application roles distinct. Teams OFF copy removes team-only destinations and workflows rather than labeling them as disabled choices. Team membership cannot imply App Console access. Describe legitimate conditional actions without assuming all readers can use them.
3. Keep related links context-specific and filter them against the reader's authorized topic catalogue. Direct links to unavailable topics must remain unavailable, and public Help must reject Guide-only subjects. A Guide link never grants the reader access.
4. Maintain substantive English/Indonesian parity: same meaning, boundaries, conditions, and consequences, natural wording in both languages. Preserve recognizable application labels and their localized equivalents. Avoid untranslated filler and technical jargon where plain wording is sufficient.
5. Revisit impacted articles with every feature/permission/policy change, including removals and default changes. Document the verified current behavior; qualify planned behavior separately in product/architecture documentation, not as usable Guide instructions.

The current Guide registry is in `web/src/features/auth/guide-topics.ts`; visibility and search are in `guide-access.ts`, with article rendering in `pages/guide-page.tsx` and authorization/locale contracts in `web/tests/guide-access.test.ts`.

## Continuous feature-change acceptance

Guide maintenance is a release requirement, not a separate optional cleanup. In the same change that adds, changes, removes or renames a module, page, feature, capability, default, lifecycle, notification, export, or keyboard action:

- Identify the affected Guide topics and public Help impact in the PR/review. Update the current English and Indonesian article, destinations, examples, role/scope gates and related links; remove obsolete steps.
- Record what the feature does, why to use it, who can use it, where to find it, how to perform the task, and the effect (including defaults, current results, effects on existing installations, prerequisites and expiry/security/privacy when relevant).
- Treat module enablement, deployment support, audience eligibility and exact permissions as distinct conditions. Use authorized server projections; a role label, an enabled add-on or a Guide link is not permission. Do not document unwired proposals as current controls.
- Confirm the added/changed user-visible capability has a Guide destination or a justified existing article; run the bilingual Guide access/search tests and the applicable UI/route contracts in the same PR. A release is not complete until affected Guide content is verified; operator-only Catalog recovery remains in Development/Deployment docs and must not appear as a web settings page.

## Acceptance checklist

- Each topic has a specific purpose, real navigation destination, useful substantive sections and clear effects/trade-offs; search indexes title, description, destination and relevant article content.
- Related links and section anchors open the intended current topic and maintain safe search/back state. No forbidden topics appear in the index, search results or related links; test direct unavailable links as well.
- Test unverified/guest/restricted Help, eligible App Console readers, limited read/manage permissions, Teams ON team-only actors and Teams OFF installations with both locales.
- Review the actual Guide entry point and representative long articles at 1440/390/320 px, light and dark, keyboard/touch; confirm readable hierarchy, no horizontal overflow, no inaccessible anchors or excessive empty space, and no false controls.
- Run the targeted Guide contracts and applicable frontend quality/build checks; distinguish successful build, browser evidence and any unverified deployment conditions. Use synthetic examples and accounts in test fixtures only.

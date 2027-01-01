# Portal product

Portal Starter Kit provides the reusable control and communication foundation for internal applications. It is not a finished business-domain system; a derivative adds its own work processes and reports without rebuilding identity, access, operations or shell.

## Workspaces and access

Choose Single Workspace or Team Workspace at installation. App Console administration and team membership are separate. Protected Super Admin manages application configuration and global authorities; Team Admin manages only its authorized team. Ordinary roles grant explicit permissions. A registered account is not automatically an administrator or team member. Team Workspace can start with no teams; create authorized memberships through normal management.

## Capabilities

| Area | Purpose |
| --- | --- |
| Dashboard | Current authorized overview and applicable announcements. |
| Account | Sign-in, verification, recovery, optional MFA/passkeys, profile, preferences and session management. |
| Users, Roles, Teams | Manage accounts, scoped role assignments and admissions; Teams exists only when selected at install. |
| Modules and Settings | Enable registered ready add-ons, configure policies, authentication, appearance and integrations. |
| Announcements | Global or team publications, drafts, scheduling, pinning, reader counts and authorized exports. |
| Chat | Direct conversations; in Team Workspace, authorized team channels and private groups. |
| Notifications | Required security and export notices, optional publication/browser alerts, separate Chat unread state. |
| Email Delivery | Inspect tracked application mail when configured and authorized; distinguish relay acceptance from inbox delivery. |
| Logs, Analytics, Guide | Activity/audit evidence, authorized operational health, usage and contextual help. |

Add-ons have separate readiness, activation, permissions and current scope. See [Add-ons](ADDONS.md). Web Push requires enrolled browser/device consent and deployment readiness, not just module enablement. The application supports PWA installation and responsive navigation; offline state must not imply successful server writes.

Production policies, user-specific preferences and retention settings belong to the installed product. Do not treat example environment values as universal policy. A derivative should document actual audience, work objectives, included/excluded features and permission boundaries here; see [Deriving a product](DERIVING-A-PRODUCT.md).


## Onboarding and access requests

Registration and verified identity are distinct from app and team admission. An access request is evaluated by the current authorized manager; invitations and join codes carry only their reviewed assignment intent. Existing access is not implicitly expanded by accepting another scope or membership.

## Default registration access

Administrators can configure the supported narrow registration default policy. It does not grant protected administration or arbitrary team permissions. The recipient must satisfy current eligibility and the intended target must remain valid when access is applied.

## Page guide

Use Dashboard as the authorized landing surface. Management lists have shared table filtering and explicit per-row actions. Account Preferences controls personal choices; Settings controls application policy. Guide articles explain purpose and next steps according to current entitlement. Distinguish a disabled feature, missing permission and an empty authorized result.

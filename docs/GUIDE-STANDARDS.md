# Guide content standard

Applies to the authenticated Guide. Public/restricted Help remains separately scoped to the recovery and entry flows available to that audience. Follow [Product](PRODUCT.md), [Design](../web/DESIGN.md), and actual permission/installation contracts; do not treat these writing rules as access grants.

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

## Acceptance checklist

- Each topic has a specific purpose, real navigation destination, useful substantive sections and clear effects/trade-offs; search indexes title, description, destination and relevant article content.
- Related links and section anchors open the intended current topic and maintain safe search/back state. No forbidden topics appear in the index, search results or related links; test direct unavailable links as well.
- Test unverified/guest/restricted Help, eligible App Console readers, limited read/manage permissions, Teams ON team-only actors and Teams OFF installations with both locales.
- Review the actual Guide entry point and representative long articles at 1440/390/320 px, light and dark, keyboard/touch; confirm readable hierarchy, no horizontal overflow, no inaccessible anchors or excessive empty space, and no false controls.
- Run the targeted Guide contracts and applicable frontend quality/build checks; distinguish successful build, browser evidence and any unverified deployment conditions. Use synthetic examples and accounts in test fixtures only.

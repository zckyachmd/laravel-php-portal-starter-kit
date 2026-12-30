# Global UI primitive coverage

Use the development gallery for interactive review. Verify actual product entry points separately.

## Registry inventory

| Family                            | Existing registry components                                       | Newly added registry components                                                                              | Required design coverage                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Controls and fields (A)           | button, checkbox, input, label, select, switch, textarea           | field, input-group, native-select, radio-group, slider, toggle, toggle-group, combobox, input-otp            | Label/help/errors, form group layout, prefix/suffix, compact toolbar vs normal form, checked/selected/mixed, disabled, clear, search/empty, keyboard and touch, variable OTP and recovery. |
| Navigation and disclosure (B)     | collapsible, command, context-menu, dropdown-menu, separator, tabs | accordion, breadcrumb, button-group, item, kbd, menubar, navigation-menu, pagination, scroll-area, direction | Expanded/collapsed, contextual menu, focused/selected, RTL, long breadcrumb, list scope and cursor vs pages, mobile overflow.                                                              |
| Overlays and feedback (C)         | alert, dialog, popover, sheet, skeleton, sonner, tooltip           | alert-dialog, drawer, empty, hover-card, progress, spinner                                                   | Modals and native sheets with short/long content, destructive confirmation, focus restoration, keyboard/touch, loading/empty/error, no auto-focus on mobile.                               |
| Data and media (D)                | avatar, badge, calendar, card, table                               | aspect-ratio, carousel, chart, resizable, sidebar                                                            | Shell and data compositions, charts accessible with legend/empty, reflow instead of tiny panes, keyboard resize, swipe/copy.                                                               |
| Optional communication (E)        | —                                                                  | attachment, bubble, message, message-scroller, marker, questionnaire, trace, code-block                      | Generic reusable visual primitives, not an enabled chat/AI product module; keyboard, focus, streaming/error/empty/overflow, attachments/copy.                                              |
| Targeted approved refinements (F) | composed date/time, table and shell                                | no new registry dependency                                                                                   | Compact scroll-snap time editor with optional seconds, selected range band/endpoints, checkbox mixed state and bulk selected actions, safe scope, mobile/desktop.                          |

## Design specimen set

Review families A–F in [Stitch](https://stitch.google.com/projects/812677122845424302) at 1440, 768, 390 and 320px in both themes. Annotate states and check wrapping, keyboard access, reduced motion and the [sizing matrix](../web/DESIGN.md#contextual-sizing-system-f6).

## Admission gates

1. Map each candidate to its actual official component API and usage states. Preserve default shadcn behavior and accessible interaction semantics; adapt tokens/density/radius/slots and use scoped composition for product-specific needs only. This is the required development standard, not a request to recreate primitives. See [official component catalog](https://ui.shadcn.com/docs/components/radix/input-group), [Field](https://ui.shadcn.com/docs/components/radix/field), [Combobox](https://ui.shadcn.com/docs/components/radix/combobox), [Input OTP](https://ui.shadcn.com/docs/components/radix/input-otp). No custom duplicate if an approved primitive exists.
2. Render desktop/mobile design specimens; inspect geometry, long labels, focus/touch, edge cases and light/dark. Document coverage, user approval and revisions. Do not equate a generated image with an interaction passing.
3. Only after approval, dry-run registry add; conflict-safe staging, exclusive-create new files, explicit review of any existing file diff. Already adapted button/input/theme/shell must not be overwritten. The verified isolated registry stage resolved 38 new component files + 3 upstream helpers. All were admitted by exclusive create, with zero existing-path collisions. Matching eight dependencies were installed from the existing cache: Base UI combobox, shadcn/react communication, Embla, input-otp, resizable panels, Recharts, Shiki and Vaul. The aggregate offline npm audit reports zero known vulnerabilities. Variant/context/hook utility exports were separated from React component modules to match the existing Button convention and keep Fast Refresh lint clean. The gallery is lazy, development-only; communication loads only on selection and no gallery chunk ships in the production bundle.
4. Implement by family, align shadcn variants with portal tokens and semantic names, preserve framework behavior. Form field and input groups must compose existing primitives and keep target sizes. Use example/gallery with synthetic data only; do not make fixture product routes or pretend API permissions.
5. Browser QA at actual entry points plus risk-based tests, all quality/build gates, proof of no overflow, focus return, keyboard and actual actions. Keep file picker native approval separate. Record results in the phase log and do not mark complete when only installed.

## Table selection policy

Visible-row select-all is explicitly scoped and mixed when some visible rows are selected. Selection count and scope appear in the conditional toolbar, Clear hidden when none, action menu is accessible. Preserve selection across pagination/sorting only in the same filter scope; clear on filter/search dataset changes, disabled during debounce/stale data. Fixture Mark ready/pending actually changes local synthetic rows then clears selection; production endpoint must independently enforce permissions, version/scope and expected row IDs, return partial failure details, and avoid claiming uncommitted/stale success. Destructive actions require a separate confirmation and audit.

## Time precision

- Use independently scrollable and keyboard-operable hour/minute/optional-second wheels with five visible rows; center-aligned selected number, subtle accent, tabular numerals, 32px desktop wheel rows and 44px mobile rows. Keep direct two-digit editing and explicit Apply/Cancel; avoid autofocus or involuntary scroll, and retain reduced-motion behavior.
- Default component precision remains minute (HH:mm), with a field-configurable seconds precision (HH:mm:ss). Use two columns for fixed minute fields and three for seconds fields; optional precision switch only where both formats are allowed. Validate ranges, zero-pad, preserve existing values and draft/cancel state; never silently truncate a seconds-required value. Contracts must declare accepted precision.

## Runtime gallery

Open `/preview/components/registry?family=forms` in development. The gallery uses synthetic state and a separate sidebar specimen. Verify that production excludes its routes and chunks.

| Family                        | Interactive coverage                                                                                                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A — Forms and inputs          | Field grouped labels/validation, input-group prefixes/suffixes/action, native select, exclusive radio, slider, toggle/group, searchable clearable combobox and one logical six-slot OTP with invalid/disabled examples.                       |
| B — Navigation and disclosure | Menubar, navigation menu, breadcrumb, keyboard hints, button group, accordion, item actions, real local pagination, bounded scroll and RTL direction.                                                                                         |
| C — Overlay and feedback      | Destructive alert confirmation with distinct Cancel, native Vaul drawer with local draft/save, Radix hover card plus touch details alternative, empty-to-populated fixture, progress and spinner.                                             |
| D — Data and media            | Aspect-ratio carousel, five-day Recharts sample with data legend/empty alternative, responsive resizable panes and actual official sidebar rail/mobile sheet.                                                                                 |
| E — Optional communication    | Lazy generic message/scroller/bubble/marker with thread/empty, attachment retry/uploading/completion/removal, questionnaire choices and submit, expandable trace, highlighted code and copy. No AI/chat product route or external operations. |

Keep official interaction behavior and portal tokens. See [shared controls](../web/DESIGN.md#shared-controls-and-motion) for geometry and motion.

### Unified datetime range runtime

Use Calendar, TimeOptions and Tabs. Show two months and one active clock on wide desktop, one month on narrower desktop and Dates/Times tabs with endpoint summaries on mobile. Apply ordered endpoints atomically, preserve configured precision and discard drafts on Cancel. [Stitch F2](https://stitch.google.com/projects/812677122845424302) nodes `node_10134108211728916414` and `node_15670417022848418036`.

### Table utilities and pagination runtime (F3)

Follow the [table utility contract](../web/DESIGN.md#table-utility-alignment) and [pagination rules](../web/DESIGN.md#pagination-footer-readability). Check required columns, independent export eligibility, zero matches and mobile overflow. [Stitch F3](https://stitch.google.com/projects/812677122845424302) nodes `node_10111887170939980463` and `node_11782779237722777149`.

### Non-contiguous dates and searchable options (F4 runtime)

Use `MultipleDateField` for exact date sets, `OptionSelect` for short lists and `SearchableOptionSelect` or `BadgeMultiSelect` for normalized search with optional facets. Test disabled options and empty results.

### Discoverable overlay and shell specimens (F5)

Exercise the live shell and 11 overlay variants in Components. Check collapse, Teams context, recovery, destructive confirmation, scrolling with attached actions and non-modal details. Keep preview actions local.

### Contextual sizing review (F6)

Use `/preview/components?section=overlays` to test control density, icon sizes, Dialog, AlertDialog, Sheet and Drawer widths. Check viewport clamping and touch targets against the [sizing matrix](../web/DESIGN.md#contextual-sizing-system-f6).

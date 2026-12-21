# Web Portal Design

## Direction

Build a neutral developer console. Use [Vercel in Refero Styles](https://styles.refero.design/style/f24daf3a-d43f-4dec-85a9-8ac1d5148a03) for visual direction only: clear type hierarchy, thin borders, and quiet surfaces. Do not copy the marketing layout, specific branding, logos, or decorative effects. [shadcn/ui](https://ui.shadcn.com/docs/theming) is the baseline for component anatomy and behavior.

- Set product names, labels, actions, and prose in a readable sans. Use monospace for identifiers, permission keys, code, and shortcuts, not for body text.
- Use color to distinguish focus and meaningful states, not to decorate every panel. Keep error, warning, and success separate from the brand accent and pair color with text or an icon.
- Use tables when scanning or comparing comparable records. Use a list and detail panel for Roles; reserve a matrix for editing permissions. Keep header, sidebar, tables, forms, dialogs, and drawers consistent across modules.
- Start with a 4 px spacing rhythm (4, 8, 12, 16, 24, 32). Keep touch targets at least 44 px. Wrap dense toolbars into coherent rows rather than shrinking controls; avoid document-level horizontal overflow.
- Provide accessible labels and visible focus, preserve keyboard navigation, and design empty, loading, error, disabled, and success states. Use shared skeletons, dialogs, and toasts.

## Theming contract

One stylesheet, `web/src/styles/theme.css`, owns the editable theme values. Keep layout rules, reset, and component CSS separate. This document explains roles; it is not a second place to maintain numeric color values.

| Role                  | Tokens or pattern                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Surfaces and text     | `--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--muted`, `--muted-foreground`  |
| Actions and selection | `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--accent`, `--accent-foreground`                      |
| Boundaries and focus  | `--border`, `--input`, `--ring`, `--sidebar` and corresponding sidebar roles                                                         |
| Status                | shadcn `--destructive`, plus `--portal-status-success` and `--portal-status-warning` mapped to the `success` and `warning` utilities |
| Foundations           | shadcn `--radius`; portal font family, control height, and gutter tokens under `--portal-*`                                          |

Keep shadcn token names stable; use kebab-case `--portal-*` for project-owned CSS variables. Map those roles in `web/src/styles/index.css`; put theme values in `web/src/styles/theme.css`. Keep a neutral default and light/dark modes. A new brand preset overrides the theme variables, not component source. Consume semantics through shadcn/Tailwind utilities (for example, `bg-background`, `text-foreground`, and `border-border`); do not hardcode theme hex values in product components. Check foreground/background pairings and focus in each mode before shipping.

Prefer utility classes and shared components. If a feature genuinely needs its own stylesheet, colocate it with that feature and consume the shared tokens; keep global resets and token values in `web/src/styles/`.

## FigCraft workflow and progress

Create a separate redesign file; preserve the Chrome capture baseline. Organize the redesign as `00 Progress`, `01 Foundations`, `02 Shared Components`, then one section per module. Keep theme-variable names aligned with CSS roles. Test the installed FigCraft build by switching an example brand preset and confirming that button, input, and sidebar instances update without individual edits.

Pilot: Users directory → detail drawer → Security, at desktop and mobile (six editable frames). Reuse native components where supported and link the prototype. Screenshots are references and do not count as editable frames. On `00 Progress`, track editable, wired, and QA-passed counts separately with remaining states or blockers. Record fidelity gaps rather than claiming a pixel match.

After pilot approval, extend the same treatment against the full route/state inventory. Implement approved frames in the SPA; verify two theme presets with no component edits, keyboard/focus behavior, and the actual Docker app in Chrome at 320, 390, 768, and 1440 px. Do not mark visuals verified from a typecheck alone.

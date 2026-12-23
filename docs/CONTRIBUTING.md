# Contributing

## Change workflow

1. Read [AGENTS.md](../AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md), and the local docs for the area being changed. Read [DESIGN.md](../web/DESIGN.md) for UI work and use an approved Stitch/Figma/FigCraft flow for product screens and the [primitive coverage gate](PRIMITIVE-COVERAGE.md) for new registry families.
2. Check `git status --short --branch` first. Use an isolated branch or worktree when a parallel task could overlap. Never overwrite unrelated changes, remove another worktree, or reset a user's files to clean your diff.
3. Keep changes focused. For UI, apply the required [shadcn-first behavior workflow](DEVELOPMENT.md#shadcn-first-ui-development-workflow-required): preserve the registry interaction contract; adapt presentation; justify shared custom composition. Include relevant tests or explain why no test applies; update the affected contract/docs if behavior changes. Review manifest or lockfile changes and keep credentials, test secrets, local databases, caches, and build output out of tracked changes.
4. Before committing, review staged files, run `git diff --cached --check`, and run the affected [quality gates](DEVELOPMENT.md): `composer quality` for API, `npm run quality` plus `npm run build` for web, both for shared-contract changes. Fix formatting with the project formatter rather than hand-restyling unrelated files. If a check cannot run, state the blocker and do not represent it as passing.
5. Before merge, review the diff and user workflow. UI changes need visual QA at the relevant sizes; permission changes need server-side positive and negative tests. Do not merge when required checks fail or product UI has not passed its approval gate. These are project rules; this document does not imply CI, hook, or branch-protection enforcement is already installed.

## When to write a test

Choose evidence that catches a realistic regression. Do not require a test for every file, chase a coverage percentage, or test framework internals.

- **Bug fix:** when reproducible, add the smallest failing regression test before changing behavior. Verify it fails for the original reason, then make it pass and simplify. If reproducing it in automation is impractical, record the manual steps and expected result.
- **API/auth/data:** use Pest feature or contract tests for changed HTTP responses, permission or team boundaries, validation/failure paths, and destructive or persistent changes. Assert the observable result and data/side effects that must or must not happen.
- **Web logic:** test meaningful interactions, state transitions, response decoders, or error/empty behavior at the closest reliable level. Add one integration or browser smoke test for a critical path when separate unit checks cannot prove the wiring.
- **Visual or copy-only change:** use a targeted browser/manual check when it gives stronger evidence. State the criterion (for example: no overflow on mobile, focus returns to the trigger, text fits the dialog) and the environment checked.

For behavior with clear risks, work failing test → implementation → optional refactor. In the delivery note, name the tests run or manual evidence, and explain any important gap. Passing lint, formatting, static analysis, or a build is not proof of the affected behavior.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with a scope: `type(scope): imperative summary`.

- Common types: `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `perf`, `chore`. Use the type that reflects the change, not the file extension.
- Use a scope such as `api`, `web`, `design`, or `docs`; use `repo` for changes that genuinely span the root/workspace. Avoid mixing unrelated changes into one commit.
- Keep the summary short, lower-case and imperative; omit a trailing period. Add a body for intent, tradeoffs, or migration notes. Mark a breaking change with `!` and add a `BREAKING CHANGE:` footer that explains the consumer action.

```text
feat(web): add a theme preset switcher
fix(api): reject cross-team role updates
docs(design): document the portal token contract
test(api): cover denied workspace access
```

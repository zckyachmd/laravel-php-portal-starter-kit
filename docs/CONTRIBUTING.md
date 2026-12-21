# Contributing

## Change workflow

1. Read [AGENTS.md](../AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md), and the local docs for the area being changed. Read [DESIGN.md](../DESIGN.md) for UI work and use an approved FigCraft flow for product screens.
2. Check `git status --short --branch` first. Use an isolated branch or worktree when a parallel task could overlap. Never overwrite unrelated changes, remove another worktree, or reset a user's files to clean your diff.
3. Keep changes focused. Include relevant tests or explain why no test applies; update the affected contract/docs if behavior changes. Review manifest or lockfile changes and keep credentials, test secrets, local databases, caches, and build output out of tracked changes.
4. Before committing, review staged files, run `git diff --cached --check`, and run the affected checks from [DEVELOPMENT.md](DEVELOPMENT.md). If a check cannot run, state the blocker and don't represent it as passing.
5. Before merge, review the diff and user workflow. UI changes need visual QA at the relevant sizes; permission changes need server-side positive and negative tests. Do not merge when required checks fail or product UI has not passed its approval gate. These are project rules; this document does not imply CI, hook, or branch-protection enforcement is already installed.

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

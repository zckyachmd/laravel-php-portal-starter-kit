# Development standards

## Code standards

- **API:** Follow Laravel conventions. Keep controllers focused on HTTP, validate substantial input with Form Requests and enforce authorization with policies. Use API Resources for reusable response mappings. Keep business rules out of routes.
- **Web:** Keep product logic in its feature. Separate transport, generated types, shared UI and registry primitives. Reuse shadcn behavior and follow the [design standard](../web/DESIGN.md).
- **Contracts:** Update OpenAPI and Laravel together. Regenerate web types from the contract. Keep Composer and npm dependencies separate.
- **Formatting:** Use Pint for PHP and Prettier for web files. Fix the cause of lint and type errors before submission.

## Quality checks

| Area | Required checks |
| --- | --- |
| API | Run `composer quality` in `api/`. |
| Web | Run `npm run quality` and `npm run build` in `web/`. |
| API contract | [Regenerate types](DEVELOPMENT.md#api-contract-and-same-origin-development) and run both sets of checks. |
| UI | Follow the [design standard](../web/DESIGN.md) and [primitive review](PRIMITIVE-COVERAGE.md). Verify real workflows at relevant screen sizes. |
| Shared features | Check [performance targets](PERFORMANCE.md) and update affected [Guide topics](GUIDE-STANDARDS.md). |

Review the staged changes and run `git diff --cached --check`. Exclude secrets, local databases, caches and build output. Preserve unrelated work.

## When to write a test

- **Bug fixes:** reproduce the failure and verify the fix with a focused regression test.
- **API and data:** use Pest feature tests for validation, allowed and denied access, scope isolation and persistent effects.
- **Web:** test meaningful interactions, state transitions, response decoding and errors. Use a browser for critical end-to-end paths.
- **Visual or copy changes:** check layout, text fit, keyboard focus and responsive behavior in the browser.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with a scope. Write a short lowercase imperative summary without a trailing period.

```text
fix(api): reject cross-team role updates
feat(web): add workspace switching
docs(repo): document deployment prerequisites
```

Choose the type by intent (`feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`, `perf` or `chore`). Use `repo` for changes across applications. Explain migration requirements in the body. Mark breaking changes with `!` and a `BREAKING CHANGE:` footer describing the required action.

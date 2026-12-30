---
title: "Limit BASIC DEMO checker exceptions"
ticket: 212
status: done
---

## Completion

Fixed by [PR #5475](https://github.com/tk-reawakened/rpgtoolkit-reawakened/pull/5475), merged as `e6b70b0c0493bf25072c0cdf4bfa9b20cfc82746`. Issue #5459 is closed and its project status is done.

## Audit

At `2ffcc716fb4c8be13624bbbcd51d8a3322c2583b`, the BASIC DEMO regression allowed every matching error in either known file. Its focused test passed but did not bound duplicates, so #5459 was not satisfied. The checker startup-context fix in #5469 did not remove the context-free diagnostic.

## Change and verification

The demo test permits one exact error per known file and no unrelated errors. A focused control covers zero errors, one per file, duplicates in each file, and different files, rules, and messages. Replacing the consume-once lookup with membership-only made the duplicate control fail.

- `pnpm exec tsc -b packages/script-cli`
- `pnpm --filter @tk-reawakened/script-cli typecheck:tests`
- `node --test --test-name-pattern='BASIC DEMO' packages/script-cli/test/exit-codes.test.ts` — 2 passed.

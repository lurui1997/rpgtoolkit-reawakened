---
id: 208
type: bug
title: "BASIC DEMO battle programs report unknown special"
parent: none
covers: []
after: []
tracker_id: "#5454"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5454
refined: true
hitl: false
risk: medium
severity: P2
---

# BASIC DEMO battle programs report unknown special

## Description

The script checker reports `special` as an unknown command in two BASIC DEMO battle programs. Establish whether the battle context supplies the callable before changing the checker or programs.

## Acceptance Criteria

1. The two battle programs check without erroneous unknown-command diagnostics while their damage behavior remains intact.
2. Calls that really are unknown continue to be diagnosed.
3. Focused regression tests cover the corrected behavior and its negative control.

## Investigation

Resolved by [PR #5469](https://github.com/tk-reawakened/rpgtoolkit-reawakened/pull/5469): standalone checks can explicitly supply the startup program. The investigation below records the original context gap.

The calls are valid when `stock_battle` is loaded: its startup assigns `special` a global callable, and FUN-8 allows other programs to call that global. The positional `script check` invocation receives neither a selected main file nor a package catalogue, so the two source files alone do not establish that the package is loaded. Assuming `special` exists globally would also hide a real missing-command error for projects without the package.

The project index can include resolved package startup programs, but the CLI's project reader currently passes an empty package catalogue, and the linter checks callable names within each program rather than across package startup programs. A complete fix needs an evidence-backed way to provide the effective package catalogue and use its startup bindings, and a defined behavior for the original positional invocation, which does not select a project.

The existing `--project` option accepts a running `.gam` file, not a content-pack manifest. The checked-in BASIC DEMO is an uninstalled content pack: `opening/pack.json` records `start.packagePlugins`, but `opening/files` has no `.gam`. Treating that manifest as a project or adding a package-context option would extend the TOOL-3 CLI contract; neither behavior is currently specified. A separately materialized project must resolve its actual packages, rather than assuming the pack's declared defaults remain installed.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5454
- spec — docs/spec/engine/rpgcode-language.md, FUN-8
- spec — docs/spec/engine/battle.md, BAT-5

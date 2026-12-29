---
id: 203
type: bug
title: "BASIC DEMO programs show warnings"
parent: none
covers: []
after: []
tracker_id: "#5447"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5447
refined: true
hitl: false
risk: low
severity: P2
---

# BASIC DEMO programs show warnings

## Description

A newly created BASIC DEMO project reports warnings in its own programs. Its bundled programs should check without warnings.

## Reproduction

Create a BASIC DEMO project and check its programs with `tkr script check`. The reported `dialect/sigil` warnings include eight in `Prg/home-enter.prg`.

## Cause Hypothesis

The demo's authored program text uses ignored variable sigils that the current dialect checker warns about.

## Acceptance Criteria

1. **Given** a new BASIC DEMO project, **when** its programs are checked, **then** none reports a warning.
2. **Given** the regression tests, **when** they run, **then** they check the generated demo programs and fail if a warning is introduced.
3. **Given** the current code, **when** the reproduction is checked, **then** proof that the expected behavior already holds supersedes the other criteria.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5447

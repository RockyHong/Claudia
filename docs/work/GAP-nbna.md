# GAP-nbna — Sweep code markers into cards

**Logged:** 2026-11-25 · **Source:** /super-bootstrap:setup bootstrap
**Problem:** Deferred work already visible in the code has no card. Scan source for `TODO` / `FIXME` / `XXX` / `HACK` markers, review test output for failing or skipped tests with no recent fix attempt, and note design gaps the scan surfaces. Cap at ~5 highest-signal candidates (list the rest), the user prunes, and the kept ones land through `/super-bootstrap:log`; none found → resolve with nothing logged. Precondition: source code present.
**Area:** source tree, test output, `docs/work/`

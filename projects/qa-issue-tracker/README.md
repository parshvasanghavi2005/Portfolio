# ShipBoard API Regression QA

**Type:** QA automation and test design. **System under test:** the local ShipBoard issue tracker in `../apps/shipboard`.

## Goal

Check that a user can complete a normal issue workflow without allowing unauthorized edits, invalid status jumps, or lost updates. The suite runs against an isolated in-memory SQLite database, so it does not touch a real user's project data.

## Run

From the portfolio repository root, with Node.js 22 or newer:

```bash
node --test projects/qa-issue-tracker/qa.test.js
```

## Coverage and expected results

| ID | Risk | Test | Expected result |
| --- | --- | --- | --- |
| QA-I01 | Unauthorized access | List projects without a token | HTTP 401 |
| QA-I02 | Role bypass | Viewer changes an issue | HTTP 403 |
| QA-I03 | Invalid workflow | Move backlog directly to done | HTTP 400 |
| QA-I04 | Lost update | Save with an old version number | HTTP 409; current data remains intact |
| QA-I05 | Missing audit evidence | Update issue and read detail | Activity includes the update |
| QA-I06 | Broken collaboration | Add a comment, read as viewer | Comment is visible |
| QA-I07 | Broken search | Filter by text and priority | One matching issue returned |

## Manual exploratory checks

1. Check that the board and modal remain usable at 375 px, 768 px, and desktop widths.
2. Navigate all controls with the keyboard and confirm visible focus and sensible reading order.
3. Open the same issue in two tabs; after one tab saves, confirm the other shows a conflict and can refresh.
4. Test empty search results, long titles, special characters, and session expiry.

## Defect reporting format

Record **environment, build/commit, test ID, steps, expected result, actual result, evidence, severity, and reproducibility**. Do not mark a case as passed based only on a successful HTTP response; inspect the response body and persisted state.

This is a portfolio QA exercise, not a claim of production testing.

# Parshva Sanghavi portfolio

Static portfolio site deployed from `index.html`. The `projects/` directory contains linked, reviewable artifacts.

## New QA, BA and DA projects

| Area | Project | Evidence |
| --- | --- | --- |
| QA | Issue Tracker API Regression | Automated Node.js test and risk-based test plan |
| QA | Payment Reconciliation QA | Automated API test and FinTech test matrix |
| BA | Payment Operations Workflow | Stakeholders, process map, rules, requirements, UAT |
| BA | Fleet Dispatch Requirements | Stakeholders, process map, prioritized backlog, acceptance tests |
| DA | Payment Exception Analysis | Python, 80 synthetic records, generated report |
| DA | Digital Growth Funnel Analysis | Python, 48 synthetic records, generated report |

Run both QA suites from this repository root with Node.js 22 or later:

```bash
node --test projects/qa-issue-tracker/qa.test.js projects/qa-payment-reconciliation/qa.test.js
```

Regenerate the two DA reports with Python 3:

```bash
python3 projects/da-payment-exceptions/analyze.py
python3 projects/da-growth-funnel/analyze.py
```

The payment, marketing, and test data is synthetic. The BA documents are proposed workflows. The linked apps are local demos, and no claim of deployment to a client or measured business impact is made.

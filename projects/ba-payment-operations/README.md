# Payment Operations Exception Workflow

**Role:** Business analyst portfolio case study. **Domain:** FinTech / finance operations. **Basis:** the synthetic Payment Reconciliation Lab in this repository. This is a proposed workflow, not a production client engagement.

## Problem and outcome

A payments operations team may receive captured payments, refunds, and settlement records at different times. A simple total does not tell an analyst which order is missing money or why. The proposed workflow groups records by order, calculates expected net settlement, assigns an explainable exception type, and gives an analyst a safe review path. Success means each exception has a reason, amount to investigate, owner, and next action; no demo action is mistaken for a real bank payout.

## Stakeholders

| Stakeholder | Need | Decision |
| --- | --- | --- |
| Payments analyst | Prioritized exception queue and transaction evidence | Investigate or escalate |
| Finance lead | Summary of unmatched value and aging | Assign resources and review exposure |
| Engineering | Deterministic rules and event contracts | Implement and test ingestion |
| Merchant support | Clear order-level status | Explain a customer or merchant query |
| Risk/compliance | Auditability and controlled changes | Review unusual or repeated events |

## Process map

```mermaid
flowchart LR
  A[Order created] --> B[Payment event received]
  B --> C[Verify signature and event ID]
  C --> D[Store capture, refund, settlement]
  D --> E[Calculate expected net payout]
  E --> F{Balances match?}
  F -->|Yes| G[Matched]
  F -->|No| H[Classify exception]
  H --> I[Analyst reviews evidence]
  I --> J{Need action?}
  J -->|Source correction| K[Escalate to payment provider]
  J -->|Late payout| L[Preview settlement impact]
  L --> M[Record verified payout outside demo]
  K --> E
  M --> E
```

## Business rules

1. Store monetary values as integer paise and never compare floating point currency values.
2. Expected payout = captured amount minus valid refunds. A fully refunded capture may legitimately have zero payout.
3. Identify missing capture, duplicate capture, order/capture amount mismatch, excess refund, missing settlement, and settlement mismatch separately.
4. Reject unsigned or incorrectly signed webhooks; a repeated event ID must not create a second financial record.
5. A preview must use the same reconciliation logic as the dashboard and roll back its temporary database changes.
6. A demo settlement is a simulation; the UI must not label it as confirmed bank money.

## Prioritized requirements

| ID | Priority | Requirement | Acceptance criterion |
| --- | --- | --- | --- |
| FR-01 | Must | Join order, capture, refund, settlement records | An order-level row shows source amounts and net expected payout |
| FR-02 | Must | Classify exceptions | Each mismatch has one explicit reason and amount to investigate |
| FR-03 | Must | Filter by status and merchant | Analyst can find a known order/merchant in two actions |
| FR-04 | Must | Verify signed events and replay IDs | Bad signature rejected; duplicate event is acknowledged without duplicate data |
| FR-05 | Should | Preview settlement correction | Before/after status shown; dashboard remains unchanged after preview |
| FR-06 | Should | Show next action and priority | Analyst sees a suggested next step for each exception |
| NFR-01 | Must | Currency precision | No rounding drift in partial refund cases |
| NFR-02 | Must | Auditability | Every applied correction has source event and timestamp in an implementation intended for production |

## User stories

- As a **payments analyst**, I want to see why an order is unmatched so I can route it to the right investigation queue.
- As a **finance lead**, I want the unmatched amount by reason so I can focus on large or aging exposures.
- As an **engineer**, I want duplicate webhooks to be safe to replay so retries do not double count money.

## UAT scenarios

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| UAT-1 | Capture and payout match | Reconciliation runs | Order is matched with zero impact |
| UAT-2 | Capture exists but payout is late | Analyst opens case | Missing settlement amount and next step are shown |
| UAT-3 | Capture is fully refunded | Reconciliation runs | Zero expected payout is not flagged as missing |
| UAT-4 | Same settlement event arrives twice | Events are ingested | One settlement record is stored |
| UAT-5 | Analyst previews a correction | Preview completes | Before/after results display; stored dashboard stays unchanged |

## Measures and limitations

Track exception count, unmatched paise, age to resolution, false-positive rate, and repeat-event rate. The current app uses six **synthetic** merchant scenarios and has no real provider integration, real users, or measured business impact. This case study specifies a future operations process; it does not claim those future features are already implemented.

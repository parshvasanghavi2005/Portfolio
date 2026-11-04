# Payment Reconciliation QA Suite

**Type:** FinTech QA automation. **System under test:** the synthetic reconciliation app in `../apps/payment-reconciliation`.

## Goal

Test the financially sensitive paths: exception detection, transaction isolation in a what-if preview, signed event acceptance, invalid signature rejection, and idempotent webhook replay. All data is synthetic and the test creates an in-memory database.

## Run

```bash
node --test projects/qa-payment-reconciliation/qa.test.js
```

Requires Node.js 22 or newer. The app does not process real payments.

## Test matrix

| ID | Input or condition | Expected result |
| --- | --- | --- |
| QA-P01 | Six seeded orders | Two matched, four exceptions |
| QA-P02 | Duplicate payment | Classified as `DUPLICATE_PAYMENT` |
| QA-P03 | Preview missing settlement | Projected match; stored dashboard unchanged |
| QA-P04 | Preview a duplicate capture | HTTP 400; no data mutation |
| QA-P05 | Webhook with invalid HMAC | HTTP 401 |
| QA-P06 | Valid signed settlement event | Accepted once; matching order status updates |
| QA-P07 | Same event ID replayed | `replayed: true`; no duplicate settlement |

## Additional risk-based manual tests

- Zero, negative, and very large amounts; fully refunded payments; excess refunds.
- Two different events sharing one ID; malformed JSON; missing signature; wrong secret.
- A late settlement arriving after a refund; repeated apply attempts; concurrent event delivery.
- Currency precision: all calculations should use integer paise rather than floating point rupees.

For every defect, record test data, exact request, response, expected calculation, actual calculation, and whether stored financial records changed. This is a portfolio QA exercise, not a production audit.

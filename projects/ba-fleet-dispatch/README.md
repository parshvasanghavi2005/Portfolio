# Fleet Dispatch Requirements & Process Analysis

**Role:** Business analyst portfolio case study. **Domain:** transport operations. **Basis:** TransitOps frontend concepts. This is a requirements exercise, not a claim that a fleet operator adopted the process.

## Problem statement

Dispatchers need to know whether a vehicle and driver are available before assigning a trip. Separate lists for vehicles, licenses, maintenance, fuel, and active trips make that decision slow and error-prone. The proposed platform presents shared operational status and blocks assignments that violate basic readiness rules.

## Stakeholder map

| Stakeholder | Primary task | Data needed |
| --- | --- | --- |
| Dispatcher | Create and monitor trips | Availability, capacity, routes, ETA |
| Fleet manager | Maintain usable assets | Vehicle status, maintenance, utilization |
| Driver | See assigned trips | Schedule, route and vehicle |
| Safety officer | Verify compliance | License expiry, driver status |
| Finance analyst | Review operating cost | Fuel, maintenance, trip activity |

## Current-to-target workflow

```mermaid
flowchart LR
  A[Trip request] --> B[Check available vehicle]
  B --> C[Check capacity and maintenance status]
  C --> D[Check driver status and license]
  D --> E{All checks pass?}
  E -->|No| F[Explain blocked assignment]
  E -->|Yes| G[Assign vehicle and driver]
  G --> H[Set trip active]
  H --> I[Update fleet utilization and dashboard]
  I --> J[Complete trip and release resources]
```

## Business rules

1. A vehicle marked **In Shop** or **Retired** cannot be assigned to a new trip.
2. An assigned driver's status must be available, and the license must be valid on the trip date.
3. Requested cargo weight must not exceed vehicle capacity.
4. One vehicle and one driver cannot have overlapping active trips.
5. A cancelled trip releases reserved resources; a completed trip updates history rather than disappearing.
6. Fleet utilization uses active/on-trip vehicles divided by active fleet, with a documented denominator.

## Requirements backlog

| ID | Priority | Requirement | Acceptance criterion |
| --- | --- | --- | --- |
| FR-01 | Must | Search and filter vehicle registry | Users filter by status, type and region |
| FR-02 | Must | View role-relevant dashboard | Dispatcher sees trips; fleet manager sees assets; safety sees compliance |
| FR-03 | Must | Validate trip assignment | Unavailable vehicle or expired license yields an explicit error |
| FR-04 | Must | Track maintenance state | In-shop vehicles are excluded from assignable choices |
| FR-05 | Should | Export operational records | CSV contains the currently selected record fields |
| FR-06 | Should | Show utilization and cost KPIs | Formula and source data are visible to analysts |
| NFR-01 | Must | Responsive interface | Core tasks work on desktop and mobile widths |
| NFR-02 | Should | Audit changes | Trip assignment, cancellation, and status changes identify actor and time |

## Example acceptance tests

**Story: assign a trip.** Given a vehicle with enough capacity and a driver with a valid license, when the dispatcher assigns a trip, then the trip becomes active and both resources show On Trip. Given a vehicle in maintenance, when assignment is attempted, then the request is rejected with the vehicle status in the message.

**Story: export registry.** Given a filtered vehicle list, when a fleet manager exports CSV, then the file includes column headers and only records matching the filter. Blank search results produce an empty-state message, not a broken table.

## Delivery plan and scope boundary

1. **MVP:** registry, dashboard, trip creation, availability validation.
2. **Next:** maintenance/fuel workflows, exports, analytics, role permissions.
3. **Later:** alerts, audit history, external telemetry and route integration.

The existing TransitOps work demonstrates frontend dashboards, role-aware views, filtering, charts, and CSV export. The validation, audit, and external integrations above are **proposed requirements** unless separately implemented and verified. This distinction is important in interviews and project descriptions.

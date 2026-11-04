# Digital Growth Funnel Analysis

**Type:** Data analysis portfolio project. **Domain:** digital marketing and finance. **Data:** 48 synthetic weekly channel records.

Run `python3 projects/da-growth-funnel/analyze.py` from the portfolio repository root. The script regenerates `synthetic_campaigns.csv` and `report.md` with no external packages.

## Questions answered

- Which channel converts impressions into clicks, leads, and sales most efficiently in the simulated dataset?
- How do CAC and ROAS differ by channel?
- What additional checks are needed before changing budget allocation?

## Method

For each of Search, Social, Email, and Influencer across 12 weeks, the script aggregates impressions, clicks, leads, conversions, spend, and revenue. It calculates CTR, lead rate, lead-to-sale rate, CAC, and ROAS using explicit denominators and writes a comparison table. The data generator uses a fixed seed for repeatability.

These are planning metrics on **synthetic data**. The analysis is descriptive; it does not establish incrementality or a causal marketing effect. A real decision needs reliable attribution, margins, refunds, time lag, and controlled testing.

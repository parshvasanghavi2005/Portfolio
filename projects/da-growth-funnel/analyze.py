"""Reproducible channel-funnel analysis on synthetic campaign data; Python 3 stdlib only."""
from collections import defaultdict
from csv import DictWriter
from pathlib import Path
from random import Random

ROOT = Path(__file__).parent
RNG = Random(641)
CHANNELS = {
    "Search": (0.040, 0.16, 0.22, 7500),
    "Social": (0.022, 0.12, 0.13, 5900),
    "Email": (0.065, 0.20, 0.27, 1800),
    "Influencer": (0.018, 0.15, 0.10, 6800),
}
ROWS = []
for week in range(1, 13):
    for channel, (ctr, lead_rate, conversion_rate, base_spend) in CHANNELS.items():
        impressions = RNG.randint(12_000, 42_000)
        clicks = round(impressions * ctr * RNG.uniform(.82, 1.18))
        leads = round(clicks * lead_rate * RNG.uniform(.82, 1.18))
        conversions = round(leads * conversion_rate * RNG.uniform(.78, 1.22))
        spend = round(base_spend * RNG.uniform(.85, 1.15))
        revenue = conversions * RNG.choice([1100, 1300, 1500])
        ROWS.append({"week": week, "channel": channel, "impressions": impressions, "clicks": clicks, "leads": leads, "conversions": conversions, "spend_inr": spend, "revenue_inr": revenue})

with (ROOT / "synthetic_campaigns.csv").open("w", newline="") as stream:
    writer = DictWriter(stream, fieldnames=ROWS[0].keys())
    writer.writeheader()
    writer.writerows(ROWS)

totals = defaultdict(lambda: defaultdict(int))
for row in ROWS:
    for key in ["impressions", "clicks", "leads", "conversions", "spend_inr", "revenue_inr"]:
        totals[row["channel"]][key] += row[key]
ratio = lambda top, bottom: top / bottom if bottom else 0
lines = ["# Synthetic Digital Growth Funnel — Analysis Report", "", "A 12-week, four-channel planning dataset with 48 synthetic rows. The results are an analysis exercise, **not real campaign performance**.", "", "## Channel comparison", "", "| Channel | Impressions | CTR | Lead rate | Lead-to-sale | Spend | Revenue | CAC | ROAS |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]
for channel, x in totals.items():
    lines.append(f"| {channel} | {x['impressions']:,} | {ratio(x['clicks'], x['impressions']):.2%} | {ratio(x['leads'], x['clicks']):.2%} | {ratio(x['conversions'], x['leads']):.2%} | ₹{x['spend_inr']:,} | ₹{x['revenue_inr']:,} | ₹{ratio(x['spend_inr'], x['conversions']):,.0f} | {ratio(x['revenue_inr'], x['spend_inr']):.2f}x |")
best_roas = max(totals, key=lambda channel: ratio(totals[channel]["revenue_inr"], totals[channel]["spend_inr"]))
worst_cac = max(totals, key=lambda channel: ratio(totals[channel]["spend_inr"], totals[channel]["conversions"]))
lines += ["", "## What to investigate next", "", f"**{best_roas}** has the highest modeled ROAS in this synthetic dataset. **{worst_cac}** has the highest modeled CAC. Before moving budget, validate tracking quality, conversion value, channel attribution, audience overlap, and whether the difference persists in a controlled experiment.", "", "## Metric definitions", "", "- CTR = clicks / impressions.", "- Lead rate = leads / clicks.", "- Lead-to-sale rate = conversions / leads.", "- CAC = spend / conversions.", "- ROAS = revenue / spend.", "", "## Limits", "", "The rows were generated with fixed, channel-specific rates and random variation. Therefore channel rankings are a property of the simulation, not evidence of real marketing effectiveness. Revenue ignores refunds, margins, and attribution lag; ROAS is not profit.", ""]
(ROOT / "report.md").write_text("\n".join(lines))
print(f"Wrote {len(ROWS)} rows and report.md; best modeled ROAS={best_roas}")

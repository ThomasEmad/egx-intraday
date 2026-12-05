# egx-intraday

Share of each EGX stock's session trading that was bought and sold inside the same session ("الزيرو").

- Source: egx.com.eg, Intraday Trading Statistics. Every figure is EGX's own. The only computed number is the ratio, same-session divided by total, by quantity or by value.
- `scripts/fetch.mjs` reads the page, checks that the rows add up to EGX's total row, and writes `data/latest.json` plus `data/sessions/YYYY-MM-DD.json`.
- A scheduled job runs it every 15 minutes during the session (10:00-14:30 Cairo, Sunday to Thursday), from an automated browser session, because EGX blocks GitHub runners.
- The page (`index.html`) only reads the JSON. Its refresh button re-reads the JSON; it never contacts EGX.
- `data/names.json` maps EGX's English names to Arabic names and tickers. A stock with no entry shows its English name.

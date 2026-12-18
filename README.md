# Adjustment Support

Adjustment-support tool for residential appraisal (UAD 3.6). Static web app in `web/`, team data in Supabase.

- `web/index.html`, `web/app.js`: screens (setup, adjustments, export)
- `web/engine.js`: column mapping, cleanup rules, time trend, data health checks
- `web/analysis.js`: the adjustment methods
- `web/export.js`: commentary, PDFs, exhibit images, workfile workbook
- `web/store.js`, `web/config.js`: sign-in and storage (team database on the deployed site, browser storage on localhost or with `?local`)
- `test/`: scripts that run the engine and the full browser flow against sample MLS exports

Deploys to Vercel from this repository; `vercel.json` serves the `web` folder as-is, with no build step.

# DESIGN — Day99 Risk Desk

## Audience-first references
Clinical trial registries, Kaggle competition pages, lab reports: white/ink, tabular numbers,
risk bands, provenance labels. Not a SaaS landing page. First screen = the workbench itself.

## Layout (mobile-first, single page)
1. Header: title, one-line task, badges: "SYNTHETIC COHORT", "Landmark day 99", "Novartis Kaggle · $50k · closes 18 Mar 2027".
2. Controls card: seed, cohort size, landmark day (default 99), ridge λ, horizon days,
   risk-set toggle, [Run model] [Upload CSV] — buttons wrap, min-height 44px.
3. Results: KPI strip (patients in risk set, events, CV concordance, apparent concordance,
   records dropped by leakage guard), calibration table by risk quintile, coefficient table
   (feature, β, ground-truth β for synthetic, |β| bar), top-risk patient table (rank, id, risk score, quintile).
4. Exports: [Download submission CSV] [Download model card JSON].
5. Method & honesty footer: landmarking, Cox/Breslow, concordance definition, synthetic
   disclaimer, rules-acceptance gate, assumed submission format.

## Visual system
- Ink #14213d on paper #f7f5ef; accent teal #0e7c7b; risk ramp green→amber→red for quintiles.
- Serif display (Georgia) + system sans body; tabular-nums for all metrics.
- Cards with 1px borders, 12px radius; tables in overflow-x:auto wrappers; no fixed widths.
- 360px rule: KPI strip wraps 2-col, buttons full-width stack, tables scroll horizontally
  inside their card (page itself never scrolls sideways).

## Engine architecture
- `src/engine.js` — pure functions, no DOM: RNG, synthetic cohort, landmark features,
  Cox fit, concordance, KM, calibration, CV, CSV parse/serialise. UMD-ish export for node:test.
- `src/app.js` — DOM wiring only. `index.html` + `src/styles.css`.
- `test/engine.test.js` — node:test, exact assertions (determinism, leakage guard counts,
  concordance on hand-computed cases, Cox recovers sign of strong synthetic effects,
  CV concordance > 0.6 on synthetic, CSV round-trip).
- `pipeline/` — Python mirror for real Kaggle layout (numpy only).

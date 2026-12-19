# GRILL — Day99 Risk Desk (Novartis Kaggle lane)

Date: 19 Dec 2026. Builder: Muse for Pintu Kumar (solo, professional, India, graduated 2022).

## Verified facts (official/primary sources, checked 19 Dec 2026)
- Competition: "Novartis - Breast Cancer Progression Prediction", Kaggle slug `novartis-breastcancer`
  (verified via Kaggle API competitions/list with Pintu's stored token; title, reward "50,000 Usd",
  maxTeamSize 5, evaluationMetric "Novartis Metric").
- Task: rank relative risk of earlier disease worsening (progression-free survival) from early
  clinical records — first 99 days of treatment (Kaggle/Novartis announcements).
- Prize pool $50,000 across 7 places, 1st $12,000 (secondary guide reading Kaggle rules 19 Dec;
  re-verify split on rules page after Pintu accepts rules).
- Timeline: started 17 Dec 2026; entry/team-merger deadline 11 Mar 2027 23:59 UTC
  (12 Mar 05:29 IST); final submission 18 Mar 2027 23:59 UTC (19 Mar 05:29 IST).
- Field: 1,663 teams on 19 Dec (Kaggle competitions page). Public leaderboard top score 0.71
  with many teams tied at 0.71 (Kaggle API leaderboard/view, 19 Dec) — metric is coarse/small
  public split; do not over-index on public LB.
- Data files (Kaggle API data/list, metadata only): train.csv (596 KB) + longitudinal tables
  train/{ECG,ECOG,PriorMED,PriorRAD,PriorSUR,QS1,QS2,VS}.csv; test.csv (5.8 KB) + same tables;
  sample_submission.csv (145 B). Private test is presumably larger.
- Eligibility: Kaggle standard rules (18+, sanctioned-region exclusions; India eligible),
  solo allowed (team size 1–5), free entry. No student restriction found.
- AI/pre-existing code: Kaggle competitions allow code/tools; winners typically must share
  solution write-up/code per competition rules — re-verify exact clause on rules page.
- Demo voice: no demo-video requirement found for Kaggle; video is our submission-pack asset only.

## Hard gates / unknowns
1. RULES ACCEPTANCE GATE: competition data is "Subject to Competition Rules". We have NOT
   downloaded train/test data and will not until Pintu accepts the rules in his browser
   (parent executes; this agent has no live browser). Today's build therefore trains on a
   clearly labelled SYNTHETIC cohort with a known hazard, plus a ready-to-run pipeline for
   the real files. No leaderboard score is claimed.
2. Exact metric definition, target column names, and submission format must be confirmed from
   the Overview/Data/Evaluation pages after rules acceptance (sample_submission.csv is 145 B;
   assumed `id,prediction` until verified).
3. Landmark semantics: "first 99 days" — confirm whether patients progressing before day 99
   are excluded (landmark risk set) or included with truncated records. Public notebook titles
   ("Day 100 Risk Set", "Landmark PFS") suggest landmarking; our engine supports both and
   reports the choice.

## Why this lane (scoring summary; full board in submission pack)
Highest verified real-cash pool that is already open (building now is in-window, no prep
disclosure problem), solo/India eligible, and buildable end-to-end today as a modelling
workbench + pipeline. Field is large (1,663) and survival specialists will be strong — win
probability is modest; the asset is a correct, leakage-safe landmark pipeline that can be
pointed at real data the day rules are accepted, then iterated to March.

## Audience
Kaggle competitor / clinical data scientist who must (a) not leak post-day-99 information,
(b) turn 8 longitudinal tables into patient-level features, (c) rank risk with a defensible
survival model, (d) sanity-check concordance/calibration before submitting a CSV.
Design language: clinical-registry / lab-report — dense but legible tables, risk quintiles,
explicit synthetic-data labelling, no marketing fluff. Mobile-first (360 px, no overflow).

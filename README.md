# Day99 Risk Desk

**Live demo:** https://day99-risk-desk.vercel.app

Day99 Risk Desk is a static, leakage-safe landmark survival workbench for exploring early progression risk. It creates patient-level longitudinal summaries using records through the selected landmark, fits a ridge-penalised Cox model with Breslow handling for tied events, and reports concordance and risk-quintile calibration.

## Synthetic data only

The browser's default cohort and the included pipeline generator produce fictional data with a known Weibull-Cox hazard. The `SYNTHETIC COHORT` badge, model card, exports, and this document identify that provenance. These results are not clinical evidence, a clinical model, or a Kaggle score. Do not use them to make care decisions.

The browser can also accept a patient-level CSV with `id,time,event` and one or more numeric feature columns. Uploaded data stays in the browser tab and is labelled `UPLOADED CSV`. Use data only when you are authorized to do so.

## Run the workbench

Open `index.html` directly in a modern browser. There is no build step, package manager, or runtime dependency. Set the seed, cohort size, landmark day, ridge penalty, horizon, and landmark risk-set option, then select **Run model**. The default risk set excludes patients whose event or censoring time is at or before day 99.

Upload CSV files with this shape:

```csv
id,time,event,age,biomarker
P001,210,1,58,1
P002,260,0,64,0
```

Download the ranked `id,prediction` CSV or a JSON model card from the current run. Higher linear predictors rank as higher risk. The assumed submission header is unverified against the competition's sample file.

## Tests

Node.js 18 or newer is required for the built-in test runner:

```sh
node --test
```

The suite covers seeded generation, the day-99 leakage guard, risk-set exclusions, hand-computed concordance cases, Cox fitting, cross-validation, calibration, Kaplan–Meier estimates, and CSV exports.

## NumPy pipeline

Python 3 and NumPy are required. Generate the documented synthetic Kaggle-like layout and fit/evaluate the Cox model:

```sh
python3 pipeline/make_synthetic.py
python3 pipeline/train.py --data-dir data_synth --landmark 99 --lambda 1.0 --out submission.csv
```

`make_synthetic.py` writes `data_synth/train.csv` and simplified `data_synth/train/{ECOG,VS,QS1}.csv` longitudinal tables. `train.py` reports apparent and seeded five-fold concordance and writes a descending-risk `id,prediction` CSV. These files mimic part of the competition folder shape; the exact competition target names, metric, and submission schema have not been confirmed here.

## Novartis competition context

The project is designed for the Kaggle **Novartis - Breast Cancer Progression Prediction** lane, where the modelling task is to rank progression-free survival risk from early treatment records. The GRILL research recorded a $50,000 prize pool and a final submission deadline of 18 March 2027 (23:59 UTC), checked 19 December 2026. Competition details can change; check the current Kaggle Overview, Data, Evaluation, and Rules pages before acting on them.

## Rules-acceptance gate

Competition data has not been downloaded or used. Accept the competition rules in a browser before accessing its files. After acceptance, confirm the official outcome columns, metric definition, evaluation procedure, and sample submission format before adapting this workbench or pipeline to real data. This repository makes no leaderboard claim and does not submit to Kaggle.

## Privacy

The synthetic cohort contains no personal data. Do not add personal email addresses, phone numbers, credentials, or patient-identifying records to this repository.

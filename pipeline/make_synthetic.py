#!/usr/bin/env python3
"""Create a small, explicitly synthetic cohort in a Kaggle-like directory."""
import argparse
import csv
from pathlib import Path

import numpy as np


def write_csv(path, rows, fields):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def make_synthetic(out_dir="data_synth", seed=7, n=600):
    rng = np.random.default_rng(seed)
    patients = []
    ecog_rows, vs_rows, qs_rows = [], [], []
    for index in range(n):
        patient_id = f"P{index + 1:04d}"
        age = int(rng.integers(42, 81))
        ecog = int(np.clip(np.rint(rng.uniform(0, 2.2)), 0, 3))
        prior_lines = int(rng.integers(0, 5))
        tumour_burden = max(0.2, 1.4 + rng.normal(0, 0.65))
        biomarker = int(rng.random() < 0.38)
        slopes = {
            "ecog": 0.0015 + 0.006 * rng.normal() + 0.003 * ecog,
            "systolic": -0.008 + 0.075 * rng.normal(),
            "pain": 0.002 + 0.012 * rng.normal(),
            "fatigue": 0.001 + 0.011 * rng.normal(),
        }
        eta = (0.12 * ((age - 60) / 10) + 0.64 * ecog + 0.22 * prior_lines +
               0.46 * tumour_burden - 0.30 * biomarker + 1.5 * slopes["ecog"] * 100 +
               -0.42 * slopes["systolic"] * 10 + 0.72 * slopes["pain"] * 10 +
               0.67 * slopes["fatigue"] * 10)
        u = max(float(rng.random()), 1e-12)
        event_time = 430 * (-np.log(u) / np.exp(eta * 0.42)) ** (1 / 1.35)
        censor_time = 125 + rng.random() * 120
        event = int(event_time <= censor_time)
        time = max(1, int(round(min(event_time, censor_time))))
        patients.append({"id": patient_id, "time": time, "event": event, "age": age,
                         "ecog": ecog, "prior_lines": prior_lines,
                         "tumour_burden": round(tumour_burden, 5), "biomarker": biomarker})
        for day in range(0, min(180, time) + 1, 14):
            ecog_rows.append({"id": patient_id, "day": day,
                              "value": round(float(np.clip(ecog + slopes["ecog"] * day + rng.normal(0, 0.18), 0, 4)), 5)})
            vs_rows.append({"id": patient_id, "day": day,
                            "value": round(float(124 - 0.12 * age + slopes["systolic"] * day + rng.normal(0, 7)), 5)})
            qs_rows.append({"id": patient_id, "day": day,
                            "pain": round(float(np.clip(3.2 + slopes["pain"] * day + rng.normal(0, 1.1), 0, 10)), 5),
                            "fatigue": round(float(np.clip(3.6 + slopes["fatigue"] * day + rng.normal(0, 1.1), 0, 10)), 5)})
    root = Path(out_dir)
    write_csv(root / "train.csv", patients,
              ["id", "time", "event", "age", "ecog", "prior_lines", "tumour_burden", "biomarker"])
    write_csv(root / "train" / "ECOG.csv", ecog_rows, ["id", "day", "value"])
    write_csv(root / "train" / "VS.csv", vs_rows, ["id", "day", "value"])
    write_csv(root / "train" / "QS1.csv", qs_rows, ["id", "day", "pain", "fatigue"])
    return root


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", default="data_synth")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--n", type=int, default=600)
    args = parser.parse_args()
    location = make_synthetic(args.out_dir, args.seed, args.n)
    print(f"Wrote synthetic cohort (n={args.n}, seed={args.seed}) to {location}")

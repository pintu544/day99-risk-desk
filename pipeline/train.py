#!/usr/bin/env python3
"""Landmark Cox pipeline for the documented synthetic Kaggle-like CSV layout."""
import argparse
import csv
from pathlib import Path

import numpy as np


SIGNALS = ("ecog", "systolic", "pain", "fatigue")


def read_csv(path):
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def slope(xs, ys):
    if len(xs) < 2:
        return 0.0
    x = np.asarray(xs, dtype=float)
    y = np.asarray(ys, dtype=float)
    xc = x - x.mean()
    return float(np.dot(xc, y - y.mean()) / np.dot(xc, xc)) if np.dot(xc, xc) else 0.0


def landmark_rows(data_dir, landmark):
    root = Path(data_dir)
    patients = read_csv(root / "train.csv")
    raw = {signal: {} for signal in SIGNALS}
    for signal, filename, columns in (
        ("ecog", "ECOG.csv", ("value",)),
        ("systolic", "VS.csv", ("value",)),
        ("pain", "QS1.csv", ("pain",)),
        ("fatigue", "QS1.csv", ("fatigue",)),
    ):
        for record in read_csv(root / "train" / filename):
            day = float(record["day"])
            if day <= landmark:
                value = float(record[columns[0]])
                raw[signal].setdefault(record["id"], []).append((day, value))
    rows = []
    dropped = 0
    for signal, filename, _ in (("ecog", "ECOG.csv", ()), ("systolic", "VS.csv", ()), ("pain", "QS1.csv", ()), ("fatigue", "QS1.csv", ())):
        for record in read_csv(root / "train" / filename):
            if float(record["day"]) > landmark:
                dropped += 1
    for patient in patients:
        time = float(patient["time"])
        if time <= landmark:
            continue
        features = {
            "age": (float(patient["age"]) - 60) / 10,
            "ecog": float(patient["ecog"]),
            "prior_lines": float(patient["prior_lines"]),
            "tumour_burden": float(patient["tumour_burden"]),
            "biomarker": float(patient["biomarker"]),
        }
        for signal in SIGNALS:
            values = sorted(raw[signal].get(patient["id"], []))
            xs = [item[0] for item in values]
            ys = [item[1] for item in values]
            mean = float(np.mean(ys)) if ys else 0.0
            features[f"{signal}_last"] = ys[-1] if ys else 0.0
            features[f"{signal}_slope"] = slope(xs, ys)
            features[f"{signal}_mean"] = mean
            features[f"{signal}_sd"] = float(np.std(ys)) if ys else 0.0
            features[f"{signal}_count"] = float(len(ys))
            features[f"{signal}_missing"] = float(not ys)
        features["ecog_slope"] *= 100
        features["systolic_slope"] *= 10
        features["pain_slope"] *= 10
        features["fatigue_slope"] *= 10
        rows.append({"id": patient["id"], "time": time, "event": int(patient["event"]), "features": features})
    names = list(rows[0]["features"]) if rows else []
    return rows, names, dropped


def fit_cox(rows, names, ridge):
    x0 = np.asarray([[row["features"][name] for name in names] for row in rows], dtype=float)
    times = np.asarray([row["time"] for row in rows], dtype=float)
    events = np.asarray([row["event"] for row in rows], dtype=int)
    means = x0.mean(axis=0)
    sds = x0.std(axis=0)
    sds[sds == 0] = 1.0
    x = (x0 - means) / sds
    event_times = np.unique(times[events == 1])
    beta = np.zeros(x.shape[1])

    def objective(b):
        eta = np.clip(x @ b, -30, 30)
        exp_eta = np.exp(eta)
        ll = -0.5 * ridge * (b @ b)
        for t in event_times:
            deaths = (times == t) & (events == 1)
            ll += eta[deaths].sum() - deaths.sum() * np.log(exp_eta[times >= t].sum())
        return float(ll)

    current = objective(beta)
    for _ in range(80):
        eta = np.clip(x @ beta, -30, 30)
        weights = np.exp(eta)
        gradient = -ridge * beta
        information = ridge * np.eye(x.shape[1])
        for t in event_times:
            deaths = (times == t) & (events == 1)
            risk = times >= t
            xr = x[risk]
            wr = weights[risk]
            s0 = wr.sum()
            mean_x = (wr[:, None] * xr).sum(axis=0) / s0
            second = (xr.T * wr) @ xr / s0
            gradient += x[deaths].sum(axis=0) - deaths.sum() * mean_x
            information += deaths.sum() * (second - np.outer(mean_x, mean_x))
        if np.linalg.norm(gradient) < 1e-6:
            break
        step = np.linalg.solve(information + 1e-8 * np.eye(x.shape[1]), gradient)
        scale = 1.0
        candidate = beta + step
        while scale > 1 / 1024 and objective(candidate) < current:
            scale /= 2
            candidate = beta + scale * step
        if np.max(np.abs(scale * step)) < 1e-7:
            beta = candidate
            break
        beta = candidate
        current = objective(beta)
    return beta / sds, means, sds


def concordance(rows, scores):
    concordant = 0.0
    comparable = 0
    for i in range(len(rows)):
        for j in range(i + 1, len(rows)):
            a, b = rows[i], rows[j]
            if a["time"] == b["time"]:
                if a["event"] != b["event"]:
                    early, late = (i, j) if a["event"] else (j, i)
                else:
                    continue
            elif a["time"] < b["time"]:
                early, late = i, j
                if not a["event"]:
                    continue
            else:
                early, late = j, i
                if not b["event"]:
                    continue
            comparable += 1
            concordant += 1.0 if scores[early] > scores[late] else 0.5 if scores[early] == scores[late] else 0.0
    return concordant / comparable if comparable else float("nan")


def cross_validate(rows, names, ridge, seed=7, folds=5):
    order = np.random.default_rng(seed).permutation(len(rows))
    buckets = np.array_split(order, folds)
    values = []
    for test_indices in buckets:
        test_set = set(test_indices.tolist())
        train = [row for i, row in enumerate(rows) if i not in test_set]
        test = [row for i, row in enumerate(rows) if i in test_set]
        if not train or not test:
            continue
        beta, _, _ = fit_cox(train, names, ridge)
        scores = [sum(beta[j] * row["features"][name] for j, name in enumerate(names)) for row in test]
        value = concordance(test, scores)
        if np.isfinite(value):
            values.append(value)
    return float(np.mean(values)) if values else float("nan")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", required=True)
    parser.add_argument("--landmark", type=float, default=99)
    parser.add_argument("--lambda", dest="ridge", type=float, default=1.0)
    parser.add_argument("--out", default="submission.csv")
    args = parser.parse_args()
    rows, names, dropped = landmark_rows(args.data_dir, args.landmark)
    if len(rows) < 2:
        raise SystemExit("Not enough patients remain in the landmark risk set.")
    beta, _, _ = fit_cox(rows, names, args.ridge)
    scores = [sum(beta[j] * row["features"][name] for j, name in enumerate(names)) for row in rows]
    apparent = concordance(rows, scores)
    cv = cross_validate(rows, names, args.ridge, seed=7, folds=5)
    destination = Path(args.out)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["id", "prediction"])
        writer.writerows((row["id"], score) for row, score in sorted(zip(rows, scores), key=lambda item: item[1], reverse=True))
    print(f"Provenance: synthetic or user-supplied CSVs (no clinical data downloaded)")
    print(f"Landmark risk set: {len(rows)} patients; excluded before/equal landmark: {sum(1 for r in read_csv(Path(args.data_dir) / 'train.csv') if float(r['time']) <= args.landmark)}")
    print(f"Records dropped after day {args.landmark:g}: {dropped}")
    print(f"Concordance apparent: {apparent:.4f}")
    print(f"Concordance 5-fold CV: {cv:.4f}")
    print(f"Wrote ranked CSV: {destination}")


if __name__ == "__main__":
    main()

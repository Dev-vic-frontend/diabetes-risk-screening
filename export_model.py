"""Export the trained logistic regression pipeline to web/model.js for the static site.

Usage: python export_model.py   (run after train.py)
"""
import json
import os

import joblib

bundle = joblib.load("model.joblib")
pipe, threshold = bundle["model"], bundle["threshold"]
lr = pipe.named_steps["model"]
if lr.__class__.__name__ != "LogisticRegression":
    raise SystemExit("Best model is not logistic regression; the static export only supports that.")

spec = {
    "features": list(pipe.feature_names_in_),
    "median": pipe.named_steps["impute"].statistics_.tolist(),
    "mean": pipe.named_steps["scale"].mean_.tolist(),
    "scale": pipe.named_steps["scale"].scale_.tolist(),
    "coef": lr.coef_[0].tolist(),
    "intercept": float(lr.intercept_[0]),
    "threshold": float(threshold),
}

os.makedirs("web", exist_ok=True)
with open("web/model.js", "w") as f:
    f.write("const MODEL = " + json.dumps(spec, indent=2) + ";\n")
    f.write("if (typeof module !== 'undefined') module.exports = MODEL;\n")
print("Wrote web/model.js")

# ---- Extra stats for the website: calibration, ROC and threshold trade-offs ----
# Computed from 5-fold cross-validated predictions on all records, so every score
# comes from a model that never saw that person's row.
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.metrics import roc_auc_score, roc_curve
from sklearn.model_selection import StratifiedKFold, cross_val_predict

ZERO_AS_MISSING = ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]
df = pd.read_csv("data/diabetes.csv")
y = df["Outcome"].to_numpy()
X = df.drop(columns="Outcome")
X[ZERO_AS_MISSING] = X[ZERO_AS_MISSING].replace(0, np.nan)
cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
oof = cross_val_predict(clone(pipe), X, y, cv=cv, method="predict_proba")[:, 1]

# Calibration: of the people whose score fell in each band, how many had diabetes?
edges = [0.0, 0.1, 0.2, 0.4, 0.6, 0.8, 1.0000001]
calibration = []
for lo, hi in zip(edges[:-1], edges[1:]):
    m = (oof >= lo) & (oof < hi)
    n = int(m.sum())
    calibration.append({"lo": round(lo, 2), "hi": round(min(hi, 1.0), 2), "n": n,
                        "rate": round(float(y[m].mean()), 3) if n else None})

# Threshold trade-offs at every 1% step.
curve = []
for t in np.round(np.arange(0, 1.0001, 0.01), 2):
    pred = oof >= t
    tp = int((pred & (y == 1)).sum()); fp = int((pred & (y == 0)).sum())
    fn = int((~pred & (y == 1)).sum()); tn = int((~pred & (y == 0)).sum())
    curve.append({"t": float(t),
                  "tpr": round(tp / (tp + fn), 4),
                  "fpr": round(fp / (fp + tn), 4),
                  "precision": round(tp / (tp + fp), 4) if tp + fp else None,
                  "flagged": round(float(pred.mean()), 4)})

fpr, tpr, _ = roc_curve(y, oof)
idx = np.unique(np.linspace(0, len(fpr) - 1, 80).astype(int))
stats = {
    "n": int(len(y)),
    "positives": int(y.sum()),
    "baseRate": round(float(y.mean()), 4),
    "auc": round(float(roc_auc_score(y, oof)), 4),
    "calibration": calibration,
    "curve": curve,
    "roc": [[round(float(fpr[i]), 4), round(float(tpr[i]), 4)] for i in idx],
}
with open("web/stats.js", "w") as f:
    f.write("const STATS = " + json.dumps(stats) + ";\n")
print("Wrote web/stats.js")
print("AUC (cross-validated, all rows):", stats["auc"])
for c in calibration:
    print(f"  score {c['lo']:.0%}-{c['hi']:.0%}: n={c['n']:3d}  diabetes rate={c['rate']}")
at = next(c for c in curve if abs(c["t"] - threshold) < 1e-9 or abs(c["t"] - round(threshold, 2)) < 1e-9)
print("At threshold", round(threshold, 2), ":", at)

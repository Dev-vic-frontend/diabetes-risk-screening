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

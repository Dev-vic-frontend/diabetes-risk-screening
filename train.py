"""Diabetes prediction baseline (Pima Indians Diabetes dataset).

Usage:  python train.py data/diabetes.csv
Expects the 8 standard feature columns plus an 'Outcome' column (0/1).
"""
import sys

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (classification_report, fbeta_score, precision_score,
                             recall_score, roc_auc_score)
from sklearn.model_selection import (StratifiedKFold, cross_val_predict, cross_val_score,
                                     train_test_split)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

# In this dataset a 0 in these columns means "not measured", not a real value.
ZERO_AS_MISSING = ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]


def load(path):
    df = pd.read_csv(path)
    df[ZERO_AS_MISSING] = df[ZERO_AS_MISSING].replace(0, np.nan)
    return df.drop(columns="Outcome"), df["Outcome"]


def make_pipeline(model):
    # Imputer + scaler live inside the pipeline so they are fit on training data only (no leakage).
    return Pipeline([
        ("impute", SimpleImputer(strategy="median")),
        ("scale", StandardScaler()),
        ("model", model),
    ])


def main(path):
    X, y = load(path)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=42
    )

    candidates = {
        "logistic_regression": make_pipeline(LogisticRegression(max_iter=1000, class_weight="balanced")),
        "random_forest": make_pipeline(RandomForestClassifier(n_estimators=300, class_weight="balanced", random_state=42)),
    }

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scores = {}
    for name, pipe in candidates.items():
        auc = cross_val_score(pipe, X_train, y_train, cv=cv, scoring="roc_auc")
        scores[name] = auc.mean()
        print(f"{name}: CV ROC-AUC = {auc.mean():.3f} +/- {auc.std():.3f}")

    best = max(scores, key=scores.get)
    model = candidates[best].fit(X_train, y_train)
    proba = model.predict_proba(X_test)[:, 1]
    print(f"\nBest: {best}  |  held-out test ROC-AUC = {roc_auc_score(y_test, proba):.3f}")
    print(classification_report(y_test, model.predict(X_test)))

    # --- Threshold tuning ---
    # Pick the threshold on out-of-fold predictions from the TRAINING set only,
    # so the test set stays untouched. F2 weighs recall twice as much as precision,
    # which suits screening (missing a diabetic patient is worse than a false alarm).
    oof = cross_val_predict(candidates[best], X_train, y_train, cv=cv, method="predict_proba")[:, 1]
    grid = np.arange(0.10, 0.91, 0.01)
    f2 = [fbeta_score(y_train, oof >= t, beta=2) for t in grid]
    threshold = float(grid[int(np.argmax(f2))])
    print(f"\nChosen threshold (max F2 on CV predictions): {threshold:.2f}")
    for label, t in [("default 0.50", 0.5), (f"tuned {threshold:.2f}", threshold)]:
        pred = proba >= t
        print(f"  {label}: recall={recall_score(y_test, pred):.2f}  "
              f"precision={precision_score(y_test, pred):.2f}  F2={fbeta_score(y_test, pred, beta=2):.2f}")

    # --- Feature importance ---
    perm = permutation_importance(model, X_test, y_test, scoring="roc_auc", n_repeats=30, random_state=42)
    imp = pd.DataFrame({"feature": X.columns, "mean": perm.importances_mean, "std": perm.importances_std})
    imp = imp.sort_values("mean", ascending=False)
    print("\nPermutation importance (drop in test ROC-AUC when a feature is shuffled):")
    print(imp.to_string(index=False, float_format=lambda v: f"{v:.3f}"))

    if best == "logistic_regression":
        coefs = pd.Series(model.named_steps["model"].coef_[0], index=X.columns).sort_values()
        print("\nLogistic regression coefficients (standardized; + raises diabetes risk):")
        print(coefs.to_string(float_format=lambda v: f"{v:+.2f}"))

    imp_plot = imp.iloc[::-1]
    plt.figure(figsize=(7, 4))
    plt.barh(imp_plot["feature"], imp_plot["mean"], xerr=imp_plot["std"], color="#2a6f97")
    plt.xlabel("Drop in ROC-AUC when shuffled")
    plt.title("Feature importance (permutation, test set)")
    plt.tight_layout()
    plt.savefig("feature_importance.png", dpi=150)
    print("Saved feature_importance.png")

    joblib.dump({"model": model, "threshold": threshold}, "model.joblib")
    print("Saved model.joblib (dict with 'model' and 'threshold')")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/diabetes.csv")

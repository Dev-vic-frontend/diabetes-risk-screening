"""Checks on the trained model, and that the website reproduces it exactly."""
import json
import shutil
import subprocess
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from sklearn.metrics import recall_score, roc_auc_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
FEATURES = ["Pregnancies", "Glucose", "BloodPressure", "SkinThickness",
            "Insulin", "BMI", "DiabetesPedigreeFunction", "Age"]
ZERO_AS_MISSING = ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]


@pytest.fixture(scope="module")
def bundle():
    return joblib.load(ROOT / "model.joblib")


@pytest.fixture(scope="module")
def data():
    df = pd.read_csv(ROOT / "data" / "diabetes.csv")
    X = df.drop(columns="Outcome")
    X[ZERO_AS_MISSING] = X[ZERO_AS_MISSING].replace(0, np.nan)
    return X, df["Outcome"]


@pytest.fixture(scope="module")
def web_model():
    text = (ROOT / "web" / "model.js").read_text()
    return json.loads(text[text.index("{"): text.rindex("}") + 1])


# ---------- data ----------

def test_dataset_shape(data):
    X, y = data
    assert list(X.columns) == FEATURES
    assert len(X) == 768
    assert set(y.unique()) == {0, 1}
    assert y.sum() == 268


# ---------- trained model ----------

def test_bundle_contents(bundle):
    assert set(bundle) == {"model", "threshold"}
    assert 0.05 < bundle["threshold"] < 0.95
    assert list(bundle["model"].feature_names_in_) == FEATURES


def test_scores_are_probabilities(bundle, data):
    X, _ = data
    p = bundle["model"].predict_proba(X)[:, 1]
    assert np.all((p >= 0) & (p <= 1))
    assert not np.any(np.isnan(p))


def test_held_out_performance(bundle, data):
    """Same split as train.py: the test rows were never used for training."""
    X, y = data
    _, X_test, _, y_test = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
    p = bundle["model"].predict_proba(X_test)[:, 1]
    assert roc_auc_score(y_test, p) > 0.78
    # The screening cutoff is meant to miss very few true cases.
    assert recall_score(y_test, p >= bundle["threshold"]) >= 0.9


def test_higher_glucose_raises_risk(bundle):
    base = {"Pregnancies": 2, "Glucose": 100, "BloodPressure": 70, "SkinThickness": 25,
            "Insulin": 100, "BMI": 28, "DiabetesPedigreeFunction": 0.4, "Age": 35}
    rows = pd.DataFrame([{**base, "Glucose": g} for g in (80, 110, 140, 170, 200)])
    p = bundle["model"].predict_proba(rows)[:, 1]
    assert np.all(np.diff(p) > 0)


def test_missing_values_are_handled(bundle):
    row = pd.DataFrame([{f: np.nan for f in FEATURES}])
    p = bundle["model"].predict_proba(row)[0, 1]
    assert 0 < p < 1


# ---------- website export ----------

def test_web_model_matches_trained_model(bundle, web_model):
    pipe = bundle["model"]
    lr = pipe.named_steps["model"]
    assert web_model["features"] == FEATURES
    np.testing.assert_allclose(web_model["median"], pipe.named_steps["impute"].statistics_)
    np.testing.assert_allclose(web_model["mean"], pipe.named_steps["scale"].mean_)
    np.testing.assert_allclose(web_model["scale"], pipe.named_steps["scale"].scale_)
    np.testing.assert_allclose(web_model["coef"], lr.coef_[0])
    assert web_model["intercept"] == pytest.approx(lr.intercept_[0])
    assert web_model["threshold"] == pytest.approx(bundle["threshold"])


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
def test_browser_predictions_match_sklearn(bundle):
    """Run web/predict.js on every row and compare with scikit-learn."""
    raw = pd.read_csv(ROOT / "data" / "diabetes.csv").drop(columns="Outcome")
    rows = raw.to_dict(orient="records")  # zeros stay zeros: predict.js treats them as missing
    out = subprocess.run(["node", str(ROOT / "tests" / "predict_all.js")],
                         input=json.dumps(rows), capture_output=True, text=True, check=True)
    js = np.array(json.loads(out.stdout))
    X = raw.copy()
    X[ZERO_AS_MISSING] = X[ZERO_AS_MISSING].replace(0, np.nan)
    py = bundle["model"].predict_proba(X)[:, 1]
    assert np.max(np.abs(js - py)) < 1e-12

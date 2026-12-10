# Model card: Diabetes risk screening (logistic regression)

A short, honest summary of what this model is, how it was built, how well it works and where it should not be trusted. The format follows the idea of [Model Cards for Model Reporting](https://arxiv.org/abs/1810.03993) (Mitchell et al., 2019).

> **This is an educational project. It is not a medical device, it has not been clinically validated, and its output is not a diagnosis.** Anyone worried about diabetes should get a blood test (fasting glucose or HbA1c) from a health professional.

## Model details

| | |
|---|---|
| Type | Binary classifier: logistic regression (scikit-learn), `class_weight="balanced"` |
| Pipeline | Median imputation → standardization → logistic regression |
| Inputs | 8 numeric features (see below) |
| Output | A risk score from 0 to 1, plus a per-feature breakdown of what pushed the score up or down |
| Decision cutoff | 0.19 (scores at or above this are flagged as "higher risk") |
| Version | 1.0, trained December 2026 |
| Code | [`train.py`](train.py) (training), [`export_model.py`](export_model.py) (export to the website), [`web/predict.js`](web/predict.js) (in-browser prediction) |
| License | MIT (code). The dataset keeps its original terms. |

Logistic regression was chosen over a random forest because it scored higher in cross-validation (ROC-AUC 0.844 vs 0.824) **and** because it is fully explainable: every score can be broken down into one contribution per input, which the website shows to the user.

## Intended use

- **Intended:** learning and demonstration. Showing how a screening model works, how a cutoff trades missed cases against false alarms, and which measurements matter most.
- **Intended users:** students, people curious about ML in health, and reviewers of this project.
- **Not intended:** diagnosing diabetes, deciding on treatment, replacing a blood test, or screening real patients in a clinic. It must not be used to decide whether someone *doesn't* need a test.

## Training data

The [Pima Indians Diabetes dataset](https://www.kaggle.com/datasets/uciml/pima-indians-diabetes-database), originally from the US National Institute of Diabetes and Digestive and Kidney Diseases (NIDDK).

- **768 people**, all **women aged 21 or over of Pima Native American heritage**, living near Phoenix, Arizona. Data collected in the 1980s and earlier.
- **268 (35%)** had diabetes (`Outcome = 1`) within five years of examination.
- Features: `Pregnancies`, `Glucose` (2-hour oral glucose tolerance test, mg/dL), `BloodPressure` (diastolic, mm Hg), `SkinThickness` (triceps skin fold, mm), `Insulin` (2-hour serum insulin, µU/mL), `BMI`, `DiabetesPedigreeFunction` (a family-history score), `Age`.

**Missing values.** The raw file records "not measured" as `0`. Those zeros are treated as missing and filled with the training-set median, inside the pipeline so no information leaks from test data:

| Feature | Missing |
|---|---|
| Insulin | 374 (49%) |
| SkinThickness | 227 (30%) |
| BloodPressure | 35 (5%) |
| BMI | 11 (1%) |
| Glucose | 5 (1%) |

## Evaluation

**Method.** A stratified 80/20 split (614 training, 154 test rows, `random_state=42`). Model choice and the cutoff were decided with 5-fold cross-validation on the training rows only; the test rows were used once, at the end.

**Ranking quality (ROC-AUC).**

| Measured on | ROC-AUC |
|---|---|
| 5-fold cross-validation, training rows | 0.844 |
| Held-out test set (154 rows) | 0.813 |
| 5-fold cross-validated predictions, all 768 rows (used on the website) | 0.835 |

**Results on the held-out test set at different cutoffs** (54 of the 154 test people had diabetes):

| Cutoff | Caught (recall) | Flagged who really had it (precision) | Correctly cleared (specificity) | Missed | False alarms |
|---|---|---|---|---|---|
| **0.19 (used)** | **98%** | **50%** | 47% | 1 | 53 |
| 0.44 (balanced) | 81% | 59% | 69% | 10 | 31 |
| 0.50 | 70% | 60% | 75% | 16 | 25 |

**Why 0.19?** For screening, missing someone with diabetes is worse than a false alarm, so the cutoff was chosen to maximize the F2 score (which weighs recall twice as much as precision) on cross-validated training predictions. The price is that **about half of the people flagged do not have diabetes.**

**Calibration: the score is not a probability.** Because training used `class_weight="balanced"`, scores run high. Among people whose cross-validated score fell in each band, the real share with diabetes was:

| Score band | People | Actually had diabetes |
|---|---|---|
| 0–10% | 80 | 1% |
| 10–20% | 128 | 5% |
| 20–40% | 176 | 24% |
| 40–60% | 139 | 38% |
| 60–80% | 100 | 51% |
| 80–100% | 145 | 79% |

The website shows this table next to each result ("People like you") so a score of 70% is not misread as "a 70% chance".

**What drives the score.** Standardized coefficients (log-odds per standard deviation; positive raises the score):

| Feature | Coefficient |
|---|---|
| Glucose | +1.18 |
| BMI | +0.71 |
| Pregnancies | +0.37 |
| DiabetesPedigreeFunction | +0.29 |
| Age | +0.19 |
| Insulin | −0.05 |
| BloodPressure | −0.02 |
| SkinThickness | +0.01 |

Permutation importance on the test set agrees: glucose matters by far the most, then BMI and pregnancies ([chart](feature_importance.png)).

**Website matches the model.** The browser version in `web/predict.js` reproduces scikit-learn's scores to within 1e-12 on all 768 rows. This is checked automatically on every push (see `tests/`).

## Limitations and risks

- **Narrow population.** Only women, only aged 21+, only of Pima heritage, which is a group with one of the highest diabetes rates in the world. Scores for men, younger people or other ethnic groups are **extrapolation** and may be badly wrong. The "Pregnancies" input has no meaning for men.
- **Small and old data.** 768 people, collected decades ago. The 154-row test set gives wide uncertainty: a bootstrap 95% interval for the test AUC runs from 0.74 to 0.88.
- **Base rate.** 35% of the dataset had diabetes, far above most populations. In a group where diabetes is rarer, far more of the people flagged would be false alarms.
- **Glucose test mismatch.** The model was trained on a 2-hour oral glucose tolerance test. Most people know their *fasting* or random glucose, which is a different number. Entering it gives a less reliable score.
- **Heavy imputation.** Half the insulin values and almost a third of skin-fold values were missing. When users leave optional fields blank the model fills in a typical value, which hides real differences.
- **No external validation.** The model has never been tested on data from another clinic, country or time period.
- **Not a probability** (see calibration above) and **not a diagnosis.**

## Ethical considerations

- **False reassurance is the main risk.** A low score could make someone skip a real test. The website states on every result that only a blood test can diagnose diabetes, and the cutoff is set low so that very few true cases are missed.
- **Privacy.** Scores are computed in the user's browser; the measurements are never sent to a server for prediction. Signed-in users can choose to save results, which are stored in Supabase with row-level security so only that user can read them, and can delete all their data at any time.
- **Fairness.** Because the training data comes from a single group, performance across sex, age and ethnicity is unknown and likely uneven. This model should not be used to make decisions about anyone.

## How to reproduce

```bash
pip install -r requirements.txt
python train.py data/diabetes.csv     # trains, prints metrics, saves model.joblib + feature_importance.png
python export_model.py                # writes web/model.js and web/stats.js
python -m pytest                      # runs the checks in tests/
```

# Diabetes risk prediction

Educational machine-learning project that predicts diabetes risk from the Pima Indians Diabetes dataset (768 women, age 21+). **Not a medical device and not a diagnosis.**

Live demo: https://diabetes-risk-screening.vercel.app

## How it works
- `train.py` cleans the data (zeros in Glucose, BloodPressure, SkinThickness, Insulin and BMI mean "not measured"), compares logistic regression and random forest with 5-fold cross-validation, tunes a screening threshold on out-of-fold predictions, computes permutation importance, and saves `model.joblib`.
- `app.py` is a Streamlit app that loads `model.joblib`.
- `export_model.py` exports the logistic regression coefficients to `web/model.js`; `web/` is a static site (plain HTML/JS, deployed on Vercel) that reproduces the model's predictions in the browser.

## Results
| Model | 5-fold CV ROC-AUC |
|---|---|
| Logistic regression | 0.844 |
| Random forest | 0.824 |

Held-out test ROC-AUC (logistic regression): 0.813. With the tuned threshold (0.19), recall is 0.98 and precision 0.50 on the test set, which suits screening but means about half of flagged people are false alarms. Glucose is by far the most important feature, followed by BMI and pregnancies.

![Feature importance](feature_importance.png)

## The website
The `web/` folder is a dependency-free static site with two pages: a landing page (`index.html`) and the form page (`check.html`, served at `/check`). It has a gauge, a unit toggle (mg/dL / mmol/L), input validation, dark mode, and a "what drove this score" breakdown computed from the logistic-regression coefficients. Everything runs in the browser; no data is sent anywhere. The JavaScript reproduces scikit-learn's predictions to within 1e-15 on all 768 rows.

Features on the check page: a BMI helper (metric or imperial), "People like you" calibration bars (what share of people in your score band had diabetes in the data), illustrative "what if" sliders for glucose, BMI and age, and a printable one-page summary. `model.html` shows the cross-validated ROC curve, an interactive cutoff slider (what it catches and misses), the calibration table and the model's coefficients. The numbers on those pages come from `python export_model.py`, which writes `web/model.js` and `web/stats.js` from 5-fold cross-validated predictions.

## Limitations
Trained only on women aged 21+ of Pima heritage, on a small dataset. Results may not generalize to other groups. The screening cutoff is deliberately low, so about half of flagged people are false alarms. The score is not a probability of having diabetes.

## Run it
```
pip install -r requirements.txt
python train.py data/diabetes.csv
python export_model.py
streamlit run app.py
```

## Data
`data/diabetes.csv` is the public Pima Indians Diabetes dataset (originally from the UCI repository / NIDDK).

## License
MIT, see `LICENSE`. The dataset keeps its original terms.

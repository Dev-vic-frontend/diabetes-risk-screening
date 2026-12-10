# Diabetes Risk Screening

[![Tests](https://github.com/Dev-vic-frontend/diabetes-risk-screening/actions/workflows/tests.yml/badge.svg)](https://github.com/Dev-vic-frontend/diabetes-risk-screening/actions/workflows/tests.yml)
[![Live demo](https://img.shields.io/badge/demo-live-0f766e)](https://diabetes-risk-screening.vercel.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Python](https://img.shields.io/badge/python-3.14-3776ab)
![scikit-learn](https://img.shields.io/badge/scikit--learn-1.9-f7931e)

An end-to-end machine-learning project: a diabetes risk model trained in Python, explained honestly, and shipped as a fast, private website with real user accounts.

**Live site: https://diabetes-risk-screening.vercel.app**

> ⚠️ Educational project. **Not a medical device and not a diagnosis.** Only a blood test can diagnose diabetes. See the [model card](MODEL_CARD.md) for what the model can and can't do.

<p>
  <img src="docs/screenshots/home-laptop.png" alt="Landing page on a laptop" width="68%">
  &nbsp;
  <img src="docs/screenshots/login-phone.png" alt="Sign-in page on a phone" width="26%">
</p>

## Highlights

- **Explainable predictions.** Every score is broken down into how much each measurement pushed it up or down.
- **Honest numbers.** A dedicated [model page](https://diabetes-risk-screening.vercel.app/model) shows the ROC curve, an interactive cutoff slider and a calibration table; the [model card](MODEL_CARD.md) documents limitations and risks.
- **Private by design.** The model runs entirely in the browser. Measurements are never sent to a server to get a score.
- **Real accounts.** Email + password sign-up with email confirmation, two ways to recover a password (email link or 3 security questions), and saved history protected by Postgres row-level security.
- **Tested.** 39 automatic checks run on every push, including one proving the website gives the same score as scikit-learn on all 768 records (to within 10⁻¹²).
- **Works on any screen**, with dark mode, a printable summary, unit conversion (mg/dL ↔ mmol/L) and a BMI helper.

## How it works

```mermaid
flowchart LR
    A[(Pima dataset<br/>768 records)] --> B[train.py<br/>clean · compare models<br/>tune cutoff]
    B --> C[model.joblib]
    C --> D[export_model.py]
    D --> E[web/model.js<br/>web/stats.js]
    C --> F[app.py<br/>Streamlit app]
    E --> G[Static website<br/>on Vercel]
    G <-->|sign-in · saved history| H[(Supabase<br/>Auth + Postgres)]
    U((User)) --> G
```

1. **Train.** [`train.py`](train.py) treats impossible zeros (e.g. a BMI of 0) as missing, compares logistic regression and random forest with 5-fold cross-validation, picks a screening cutoff on training data only, and saves the model.
2. **Export.** [`export_model.py`](export_model.py) writes the model's numbers to `web/model.js`, plus ROC and calibration data to `web/stats.js`.
3. **Predict in the browser.** [`web/predict.js`](web/predict.js) repeats the exact same math (median-impute → standardize → logistic regression) in about 20 lines of JavaScript.
4. **Accounts.** The site uses [Supabase](https://supabase.com) for sign-in and for storing saved results. Database rules in [`supabase/`](supabase) make sure each user can only ever read their own rows.

## Results

| Model | 5-fold CV ROC-AUC |
|---|---|
| **Logistic regression (used)** | **0.844** |
| Random forest | 0.824 |

On the held-out test set (154 people): **ROC-AUC 0.813**. At the screening cutoff of 0.19 the model **catches 98% of people with diabetes**, but about **half of the people it flags are false alarms**. That trade-off is deliberate for screening and is explained on the site. Glucose is by far the strongest signal, followed by BMI and number of pregnancies.

<img src="feature_importance.png" alt="Feature importance chart" width="560">

Full details, calibration and limitations: **[MODEL_CARD.md](MODEL_CARD.md)**.

## Screenshots

| Model page | Landing page on a phone |
|---|---|
| <img src="docs/screenshots/model-laptop.png" alt="Model performance page" width="560"> | <img src="docs/screenshots/home-phone.png" alt="Landing page on a phone" width="220"> |

## Project structure

```
├── train.py              # train + evaluate, saves model.joblib
├── export_model.py       # exports the model to the website
├── app.py                # Streamlit version of the app
├── model.joblib          # trained model + cutoff
├── data/diabetes.csv     # Pima Indians Diabetes dataset
├── web/                  # the website (plain HTML/CSS/JS, no build step)
│   ├── index.html        #   landing page
│   ├── check.html        #   the risk check (sign-in required)
│   ├── login.html        #   sign in / sign up / password recovery
│   ├── history.html      #   saved results
│   ├── model.html        #   how good is the model?
│   └── predict.js        #   the model, in JavaScript
├── supabase/             # database tables, security rules and their tests
├── tests/                # automatic checks (pytest + Node)
└── MODEL_CARD.md         # what the model is, how well it works, its limits
```

## Run it yourself

```bash
pip install -r requirements.txt
python train.py data/diabetes.csv   # train and print metrics
python export_model.py              # update the website's model files
streamlit run app.py                # optional: Streamlit version
```

Preview the website locally:

```bash
cd web
python -m http.server 8080          # then open http://127.0.0.1:8080
```

Run the tests (needs Node.js for the browser-model checks):

```bash
pip install -r requirements-test.txt
python -m pytest
```

## Tests

The [Tests workflow](.github/workflows/tests.yml) runs on every push and checks that:

- the dataset and saved model load correctly, and scores are valid probabilities;
- held-out ROC-AUC stays above 0.78 and the cutoff still catches at least 90% of cases;
- higher glucose always means a higher score, and missing values are handled;
- the website's model file matches the trained model exactly, and `predict.js` gives the same score as scikit-learn on every record;
- every page has a title, description and phone viewport, no duplicate IDs and no broken local links;
- all JavaScript parses, the check page requires sign-in, and no secret keys are shipped to the browser.

## Tech stack

Python · pandas · scikit-learn · Streamlit · HTML/CSS/JavaScript · Supabase (Auth, Postgres, row-level security) · Vercel · GitHub Actions

## Data

[Pima Indians Diabetes dataset](https://www.kaggle.com/datasets/uciml/pima-indians-diabetes-database), originally from the US National Institute of Diabetes and Digestive and Kidney Diseases. 768 women aged 21+ of Pima heritage. Because the data comes from one narrow group, results may not apply to other people. See the [model card](MODEL_CARD.md).

## License

Code: MIT, see [`LICENSE`](LICENSE). The dataset keeps its original terms.

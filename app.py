"""Streamlit app for diabetes risk prediction. Run: streamlit run app.py"""
import joblib
import numpy as np
import pandas as pd
import streamlit as st

st.set_page_config(page_title="Diabetes Risk Screening", page_icon="🩺")


@st.cache_resource
def load_model():
    bundle = joblib.load("model.joblib")
    return bundle["model"], bundle["threshold"]


model, threshold = load_model()

st.title("Diabetes risk screening")
st.caption(
    "Educational demo trained on the Pima Indians Diabetes dataset (768 women, age 21+). "
    "Not a medical device and not a diagnosis."
)

with st.form("inputs"):
    c1, c2 = st.columns(2)
    glucose = c1.number_input("Glucose (mg/dL, 2h oral glucose test)", 40, 300, 120)
    bmi = c2.number_input("BMI", 10.0, 70.0, 28.0, step=0.1)
    age = c1.number_input("Age (years)", 18, 100, 35)
    pregnancies = c2.number_input("Pregnancies", 0, 20, 1)
    bp = c1.number_input("Diastolic blood pressure (mm Hg)", 0, 200, 70,
                         help="Enter 0 if unknown")
    dpf = c2.number_input("Diabetes pedigree function", 0.0, 2.5, 0.4, step=0.01,
                          help="Family-history score; ~0.4 is typical")
    skin = c1.number_input("Skin fold thickness (mm)", 0, 100, 0, help="Enter 0 if unknown")
    insulin = c2.number_input("Insulin (mu U/ml)", 0, 900, 0, help="Enter 0 if unknown")
    submitted = st.form_submit_button("Assess risk", type="primary")

if submitted:
    row = pd.DataFrame([{
        "Pregnancies": pregnancies, "Glucose": glucose, "BloodPressure": bp,
        "SkinThickness": skin, "Insulin": insulin, "BMI": bmi,
        "DiabetesPedigreeFunction": dpf, "Age": age,
    }])
    # Same convention as training: 0 means "not measured".
    row[["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]] = (
        row[["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]].replace(0, np.nan)
    )
    prob = float(model.predict_proba(row)[0, 1])

    st.metric("Model risk score", f"{prob:.0%}")
    if prob >= threshold:
        st.warning(
            f"**Elevated risk** (score above the screening cutoff of {threshold:.0%}). "
            "Consider a follow-up with a clinician."
        )
    else:
        st.success(f"**Lower risk** (score below the screening cutoff of {threshold:.0%}).")
    st.caption(
        "The cutoff is set low on purpose so most diabetic cases get flagged; "
        "roughly half of flagged people in testing did not have diabetes."
    )

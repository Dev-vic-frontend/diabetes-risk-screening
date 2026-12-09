// Same math as the sklearn pipeline: median-impute -> standardize -> logistic regression.
const ZERO_MISSING = ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"];

function isMissing(name, v) {
  return v === null || v === undefined || Number.isNaN(v) || (ZERO_MISSING.includes(name) && v === 0);
}

// Returns the risk score plus how much each feature pushed it up or down (in log-odds).
function explain(model, values) {
  let z = model.intercept;
  const parts = model.features.map((name, i) => {
    const missing = isMissing(name, values[name]);
    const v = missing ? model.median[i] : values[name];
    const contribution = model.coef[i] * ((v - model.mean[i]) / model.scale[i]);
    z += contribution;
    return { name, contribution, missing };
  });
  return { score: 1 / (1 + Math.exp(-z)), parts };
}

function predict(model, values) {
  return explain(model, values).score;
}

if (typeof module !== "undefined") {
  module.exports = predict;
  module.exports.explain = explain;
}

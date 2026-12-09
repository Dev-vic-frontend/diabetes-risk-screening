// Shared helpers for the calibration bars ("what share of people in each score band had diabetes").
function calibrationBand(score) {
  const bands = STATS.calibration;
  return bands.find((b, i) => score >= b.lo && (score < b.hi || (i === bands.length - 1 && score <= 1))) || null;
}

function bandLabel(b) {
  return Math.round(b.lo * 100) + "–" + Math.round(b.hi * 100) + "%";
}

// Draws one bar per score band. If `score` is given, that person's band is highlighted.
function renderCalibration(container, score) {
  container.innerHTML = "";
  const mine = score === null || score === undefined ? null : calibrationBand(score);
  STATS.calibration.forEach((b) => {
    const row = document.createElement("div");
    row.className = "cal-row" + (b === mine ? " mine" : "");
    const label = document.createElement("span");
    label.className = "cal-label";
    label.textContent = bandLabel(b) + (b === mine ? " (you)" : "");
    const bar = document.createElement("div");
    bar.className = "cal-bar";
    const fill = document.createElement("i");
    bar.append(fill);
    const val = document.createElement("span");
    val.className = "cal-val";
    val.textContent = Math.round(b.rate * 100) + "% had diabetes (" + b.n + " people)";
    row.append(label, bar, val);
    container.append(row);
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = (b.rate * 100) + "%"; }));
  });
}

function calibrationSentence(score) {
  const b = calibrationBand(score);
  if (!b) return "";
  return "In the training data, " + Math.round(b.rate * 100) + "% of the " + b.n +
    " people whose score fell between " + Math.round(b.lo * 100) + "% and " + Math.round(b.hi * 100) + "%" +
    " had diabetes. Across everyone, " + Math.round(STATS.baseRate * 100) + "% did.";
}

if (typeof module !== "undefined") module.exports = { calibrationBand, calibrationSentence };

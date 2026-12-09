(function () {
  const $ = (id) => document.getElementById(id);
  const pct = (x) => Math.round(x * 100);
  const LABELS = {
    Glucose: "Glucose", BMI: "BMI", Age: "Age", Pregnancies: "Pregnancies",
    DiabetesPedigreeFunction: "Family history", BloodPressure: "Blood pressure",
    SkinThickness: "Skin fold", Insulin: "Insulin",
  };

  // ---- headline numbers ----
  const k = $("kpis");
  [[STATS.n, "patient records"], [pct(STATS.baseRate) + "%", "had diabetes (" + STATS.positives + ")"],
   [STATS.auc.toFixed(2), "ROC-AUC (cross-validated)"], ["Logistic", "regression model"]].forEach(([big, small]) => {
    const d = document.createElement("div");
    const b = document.createElement("b"); b.textContent = big;
    const s = document.createElement("span"); s.textContent = small;
    d.append(b, s); k.append(d);
  });

  // ---- ROC curve ----
  const X0 = 40, Y0 = 260, S = 240;
  const px = (f) => X0 + f * S, py = (t) => Y0 - t * S;
  let svg = "";
  [0, 0.25, 0.5, 0.75, 1].forEach((g) => {
    svg += '<line x1="' + px(g) + '" y1="' + py(0) + '" x2="' + px(g) + '" y2="' + py(1) + '" stroke="var(--line)" stroke-width="0.6"/>' +
           '<line x1="' + px(0) + '" y1="' + py(g) + '" x2="' + px(1) + '" y2="' + py(g) + '" stroke="var(--line)" stroke-width="0.6"/>' +
           '<text x="' + px(g) + '" y="276" font-size="8" text-anchor="middle" fill="var(--muted)">' + pct(g) + '</text>' +
           '<text x="34" y="' + (py(g) + 3) + '" font-size="8" text-anchor="end" fill="var(--muted)">' + pct(g) + '</text>';
  });
  svg += '<line x1="' + px(0) + '" y1="' + py(0) + '" x2="' + px(1) + '" y2="' + py(1) + '" stroke="var(--muted)" stroke-dasharray="4 3" stroke-width="1"/>';
  svg += '<path d="M' + STATS.roc.map((p) => px(p[0]).toFixed(1) + " " + py(p[1]).toFixed(1)).join(" L") +
         '" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round"/>';
  svg += '<circle id="roc-dot" r="5" fill="var(--up)" stroke="var(--card)" stroke-width="1.5"/>';
  svg += '<text x="160" y="295" font-size="8.5" text-anchor="middle" fill="var(--muted)">People without diabetes flagged by mistake (%)</text>';
  svg += '<text transform="translate(11 140) rotate(-90)" font-size="8.5" text-anchor="middle" fill="var(--muted)">People with diabetes caught (%)</text>';
  $("roc").innerHTML = svg;

  // ---- cutoff slider ----
  const slider = $("t-slider");
  function update() {
    const t = parseInt(slider.value, 10);
    const c = STATS.curve[t];
    $("t-val").textContent = t + "%";
    $("r-tpr").textContent = Math.round(c.tpr * 100);
    $("r-fpr").textContent = Math.round(c.fpr * 100);
    $("r-prec").textContent = c.precision === null ? "n/a" : pct(c.precision) + "%";
    $("r-flag").textContent = pct(c.flagged) + "%";
    const dot = $("roc-dot");
    dot.setAttribute("cx", px(c.fpr)); dot.setAttribute("cy", py(c.tpr));
    document.querySelectorAll(".presets button").forEach((b) => b.classList.toggle("on", presetValue(b.dataset.preset) === t));
  }
  function presetValue(name) {
    if (name === "site") return pct(MODEL.threshold);
    if (name === "strict") return 50;
    let best = 1, bestJ = -1;
    for (let t = 1; t <= 99; t++) {
      const j = STATS.curve[t].tpr - STATS.curve[t].fpr;
      if (j > bestJ) { bestJ = j; best = t; }
    }
    return best;
  }
  document.querySelectorAll(".presets button").forEach((b) => {
    const v = presetValue(b.dataset.preset);
    if (b.dataset.preset === "balanced") b.textContent = "Balanced (" + v + "%)";
    if (b.dataset.preset === "site") b.textContent = "This site's cutoff (" + v + "%)";
    b.addEventListener("click", () => { slider.value = v; update(); });
  });
  slider.addEventListener("input", update);
  slider.value = pct(MODEL.threshold);
  update();

  // ---- calibration ----
  renderCalibration($("cal"), null);

  // ---- coefficients ----
  const items = MODEL.features.map((f, i) => ({ name: f, c: MODEL.coef[i] }))
    .sort((a, b) => Math.abs(b.c) - Math.abs(a.c));
  const scale = Math.max(...items.map((x) => Math.abs(x.c)));
  const list = $("coefs");
  items.forEach((x) => {
    const li = document.createElement("li");
    li.className = "driver";
    const row = document.createElement("div"); row.className = "row";
    const l = document.createElement("span"); l.textContent = LABELS[x.name];
    const r = document.createElement("em");
    r.textContent = Math.abs(x.c) < 0.05 ? "little effect" : (x.c > 0 ? "+" : "−") + Math.abs(x.c).toFixed(2);
    row.append(l, r);
    const bar = document.createElement("div"); bar.className = "bar";
    const fill = document.createElement("i"); fill.className = x.c >= 0 ? "up" : "down";
    bar.append(fill); li.append(row, bar); list.append(li);
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = Math.min(50, (Math.abs(x.c) / scale) * 50) + "%"; }));
  });
})();

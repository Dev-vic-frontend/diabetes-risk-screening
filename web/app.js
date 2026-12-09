(function () {
  const $ = (id) => document.getElementById(id);
  const MGDL_PER_MMOL = 18.016;
  const LABELS = {
    Glucose: "Glucose", BMI: "BMI", Age: "Age", Pregnancies: "Pregnancies",
    DiabetesPedigreeFunction: "Family history", BloodPressure: "Blood pressure",
    SkinThickness: "Skin fold", Insulin: "Insulin",
  };
  const UNITS = { BloodPressure: " mm Hg", SkinThickness: " mm", Insulin: " mu U/ml", Age: " years" };
  const RANGES = {
    Glucose: [40, 400], BMI: [10, 70], Age: [18, 100], Pregnancies: [0, 20],
    DiabetesPedigreeFunction: [0, 2.5], BloodPressure: [30, 200], SkinThickness: [1, 100], Insulin: [1, 900],
  };
  const REQUIRED = ["Glucose", "BMI", "Age", "Pregnancies"];
  const pct = (x) => Math.round(x * 100);

  // ---- sex / unit / age notes ----
  const sex = () => document.querySelector('input[name="sex"]:checked').value;
  function syncSex() {
    const male = sex() === "male";
    $("sex-note").hidden = !male;
    $("preg-field").classList.toggle("off", male);
    $("Pregnancies").disabled = male;
  }
  document.querySelectorAll('input[name="sex"]').forEach((r) => r.addEventListener("change", syncSex));

  let unit = "mgdl";
  $("unit").addEventListener("change", (e) => {
    const g = parseFloat($("Glucose").value);
    const next = e.target.value;
    if (!Number.isNaN(g) && next !== unit) {
      $("Glucose").value = next === "mmol" ? (g / MGDL_PER_MMOL).toFixed(1) : Math.round(g * MGDL_PER_MMOL);
    }
    unit = next;
  });

  function syncAge() {
    const a = parseFloat($("Age").value);
    const note = $("age-note");
    if (!Number.isNaN(a) && (a < 21 || a > 81)) {
      note.textContent = "The training data covered ages 21 to 81. Results outside that range are extrapolations and less reliable.";
      note.hidden = false;
    } else note.hidden = true;
  }
  $("Age").addEventListener("input", syncAge);

  // ---- BMI helper ----
  $("bmi-sys").addEventListener("change", () => {
    const imp = $("bmi-sys").value === "imp";
    $("bmi-metric").hidden = imp;
    $("bmi-imp").hidden = !imp;
  });
  $("bmi-use").addEventListener("click", () => {
    const out = $("bmi-out");
    let h, w;
    if ($("bmi-sys").value === "imp") {
      h = ((parseFloat($("h-ft").value) || 0) * 12 + (parseFloat($("h-in").value) || 0)) * 0.0254;
      w = parseFloat($("w-lb").value) * 0.45359237;
    } else {
      h = parseFloat($("h-cm").value) / 100;
      w = parseFloat($("w-kg").value);
    }
    if (!(h >= 1.0 && h <= 2.6) || !(w >= 25 && w <= 350)) {
      out.textContent = "Please enter a realistic height and weight.";
      return;
    }
    const bmi = w / (h * h);
    $("BMI").value = bmi.toFixed(1);
    out.textContent = "BMI " + bmi.toFixed(1) + " has been added to the form.";
  });

  // ---- helpers ----
  function readValues() {
    const v = {};
    MODEL.features.forEach((name) => {
      const raw = $(name).value.trim();
      v[name] = raw === "" ? null : parseFloat(raw);
    });
    if (unit === "mmol" && v.Glucose !== null) v.Glucose = v.Glucose * MGDL_PER_MMOL;
    return v;
  }

  function validate(v) {
    const errors = [];
    document.querySelectorAll("input[aria-invalid]").forEach((i) => i.removeAttribute("aria-invalid"));
    MODEL.features.forEach((name) => {
      if (name === "Pregnancies" && sex() === "male") return;
      const val = v[name];
      const [lo, hi] = RANGES[name];
      let bad = false;
      if (val === null) { if (REQUIRED.includes(name)) { bad = true; errors.push(LABELS[name] + " is required."); } }
      else if (Number.isNaN(val) || val < lo || val > hi) {
        bad = true;
        const show = name === "Glucose" && unit === "mmol"
          ? (lo / MGDL_PER_MMOL).toFixed(1) + " and " + (hi / MGDL_PER_MMOL).toFixed(1) + " mmol/L"
          : lo + " and " + hi + (name === "Glucose" ? " mg/dL" : "");
        errors.push(LABELS[name] + " should be between " + show + ".");
      }
      if (bad) $(name).setAttribute("aria-invalid", "true");
    });
    return errors;
  }

  function gauge(score) {
    const cut = MODEL.threshold, high = score >= cut;
    const pt = (f, r) => {
      const a = Math.PI * (1 - f);
      return [100 + r * Math.cos(a), 100 - r * Math.sin(a)];
    };
    const [x1, y1] = pt(cut, 66), [x2, y2] = pt(cut, 94);
    const [tx, ty] = pt(cut, 106);
    const color = high ? "var(--up)" : "var(--accent)";
    $("gauge").innerHTML =
      '<path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--info-soft)" stroke-width="16" stroke-linecap="round"/>' +
      '<path id="gfill" d="M20 100 A80 80 0 0 1 180 100" pathLength="100" fill="none" stroke="' + color +
      '" stroke-width="16" stroke-linecap="round" stroke-dasharray="0 100" style="transition:stroke-dasharray .8s cubic-bezier(.2,.8,.2,1)"/>' +
      '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="var(--ink)" stroke-width="2"/>' +
      '<text x="' + tx + '" y="' + ty + '" font-size="8" text-anchor="middle" fill="var(--muted)">cutoff ' + pct(cut) + '%</text>';
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $("gfill").setAttribute("stroke-dasharray", Math.max(score * 100, 0.5) + " 100");
    }));
  }

  function drivers(parts, male) {
    const list = $("drivers");
    list.innerHTML = "";
    const shown = parts.filter((p) => !(male && p.name === "Pregnancies"));
    const scale = Math.max(1.2, ...shown.map((p) => Math.abs(p.contribution)));
    shown.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).forEach((p) => {
      const c = p.contribution;
      const li = document.createElement("li");
      li.className = "driver";
      const row = document.createElement("div");
      row.className = "row";
      const left = document.createElement("span");
      left.textContent = LABELS[p.name];
      const right = document.createElement("em");
      right.textContent = p.missing ? "not provided, typical value used"
        : Math.abs(c) < 0.05 ? "little effect" : c > 0 ? "raises score" : "lowers score";
      row.append(left, right);
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("i");
      fill.className = c >= 0 ? "up" : "down";
      bar.append(fill);
      li.append(row, bar);
      list.append(li);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        fill.style.width = Math.min(50, (Math.abs(c) / scale) * 50) + "%";
      }));
    });
  }

  // ---- "what if" sliders ----
  const WHATIF = [["Glucose", 60, 300, 1], ["BMI", 15, 60, 0.1], ["Age", 21, 80, 1]];
  let base = null, baseScore = 0, scenario = null;

  function sliderLabel(name, val) {
    if (name === "Glucose") return Math.round(val) + " mg/dL (" + (val / MGDL_PER_MMOL).toFixed(1) + " mmol/L)";
    if (name === "BMI") return val.toFixed(1);
    return Math.round(val) + " years";
  }

  function updateScenario() {
    const s = predict(MODEL, scenario);
    const now = pct(s), was = pct(baseScore), diff = now - was;
    $("sc-score").textContent = "Scenario score: " + now + "%";
    $("sc-delta").textContent = diff === 0 ? "same as your result" : (diff > 0 ? "▲ " : "▼ ") + Math.abs(diff) + " points " + (diff > 0 ? "higher" : "lower") + " than your result";
    $("sc-delta").className = diff > 0 ? "up" : diff < 0 ? "down" : "";
    $("sc-fill").style.width = Math.max(1, now) + "%";
    $("sc-fill").className = s >= MODEL.threshold ? "hi" : "lo";
    $("sc-cut").style.left = pct(MODEL.threshold) + "%";
    $("sc-text").textContent = (s >= MODEL.threshold ? "Above" : "Below") + " the screening cutoff of " + pct(MODEL.threshold) + "%.";
  }

  function initWhatIf(v, score) {
    base = Object.assign({}, v);
    baseScore = score;
    scenario = Object.assign({}, v);
    WHATIF.forEach(([name, min, max, step]) => {
      const el = $("w-" + name);
      el.min = min; el.max = max; el.step = step;
      el.value = Math.min(max, Math.max(min, v[name]));
      $("o-" + name).textContent = sliderLabel(name, v[name]);
    });
    updateScenario();
  }

  WHATIF.forEach(([name]) => {
    $("w-" + name).addEventListener("input", (e) => {
      scenario[name] = parseFloat(e.target.value);
      $("o-" + name).textContent = sliderLabel(name, scenario[name]);
      updateScenario();
    });
  });
  $("w-reset").addEventListener("click", () => { if (base) initWhatIf(base, baseScore); });

  // ---- printable summary ----
  function fillPrintSummary(v, score, parts, male, high) {
    $("ps-date").textContent = "Prepared " + new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) +
      " at diabetes-risk-screening.vercel.app";
    const rows = [["Sex", male ? "Male (model trained on women only)" : "Female"]];
    MODEL.features.forEach((name) => {
      let val;
      if (name === "Pregnancies" && male) val = "not applicable";
      else if (v[name] === null || v[name] === undefined) val = "not provided";
      else if (name === "Glucose") val = Math.round(v[name]) + " mg/dL (" + (v[name] / MGDL_PER_MMOL).toFixed(1) + " mmol/L)";
      else if (name === "BMI") val = v[name].toFixed(1);
      else val = v[name] + (UNITS[name] || "");
      rows.push([LABELS[name], val]);
    });
    const t = $("ps-table");
    t.innerHTML = "";
    rows.forEach(([k, val]) => {
      const tr = document.createElement("tr");
      const th = document.createElement("th"); th.textContent = k;
      const td = document.createElement("td"); td.textContent = val;
      tr.append(th, td); t.append(tr);
    });
    const top = parts.filter((p) => !p.missing && !(male && p.name === "Pregnancies") && Math.abs(p.contribution) >= 0.05)
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 3)
      .map((p) => LABELS[p.name] + " (" + (p.contribution > 0 ? "raised" : "lowered") + ")");
    $("ps-result").textContent = "Model score: " + pct(score) + "%, " + (high ? "above" : "below") + " the screening cutoff of " +
      pct(MODEL.threshold) + "%. " + (top.length ? "Biggest drivers: " + top.join(", ") + ". " : "") + calibrationSentence(score);
  }
  $("print-btn").addEventListener("click", () => window.print());

  // ---- submit ----
  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = readValues();
    const errors = validate(v);
    const box = $("errors");
    if (errors.length) {
      box.textContent = errors.join(" ");
      box.hidden = false;
      return;
    }
    box.hidden = true;
    const male = sex() === "male";
    const entered = Object.assign({}, v); // what the user actually typed (for the printout)
    if (male) v.Pregnancies = MODEL.mean[MODEL.features.indexOf("Pregnancies")]; // neutral: contributes 0

    const { score, parts } = explain(MODEL, v);
    const high = score >= MODEL.threshold;
    const cut = pct(MODEL.threshold);

    $("result").hidden = false;
    $("score").textContent = pct(score) + "%";
    gauge(score);
    const verdict = $("verdict");
    verdict.className = "verdict " + (high ? "high" : "low");
    verdict.innerHTML = "";
    const strong = document.createElement("strong");
    strong.textContent = high ? "Above the screening cutoff (" + cut + "%). " : "Below the screening cutoff (" + cut + "%). ";
    verdict.append(strong, document.createTextNode(high
      ? "People with this profile are worth checking with a blood test. That does not mean you have diabetes."
      : "This profile looks lower risk to the model. It is not a clean bill of health; get tested if you have symptoms or risk factors."));
    $("people-text").textContent = calibrationSentence(score);
    renderCalibration($("people-bars"), score);
    drivers(parts, male);
    initWhatIf(v, score);
    fillPrintSummary(entered, score, parts, male, high);
    if (matchMedia("(max-width: 899px)").matches) $("result").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  syncSex();
  syncAge();
})();

(async function () {
  const $ = (id) => document.getElementById(id);
  const pct = (x) => Math.round(x * 100);
  const show = (id, on) => { $(id).hidden = !on; };
  let rows = [];

  function fmtDate(iso, withTime) {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) +
      (withTime ? " " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "");
  }
  function msg(text, kind) { const m = $("data-msg"); m.textContent = text; m.className = "note " + kind; m.hidden = false; }

  show("state-loading", false);
  if (!Auth.enabled) { show("state-off", true); return; }
  $("to-login").href = Auth.page("login");
  $("change-qa").href = Auth.page("login") + "?mode=questions&next=history";

  let currentId;
  async function start(user) {
    const id = user ? user.id : null;
    if (id === currentId) return; // ignore token refreshes for the same user
    currentId = id;
    show("state-out", !user);
    show("state-in", !!user);
    if (!user) return;
    $("hello").textContent = "Signed in as " + user.email + ". Only you can see these.";
    await load();
  }

  async function load() {
    const { data, error } = await Auth.client.from("checks")
      .select("id, created_at, sex, glucose_mgdl, bmi, age, pregnancies, pedigree, blood_pressure, skin_thickness, insulin, score, model_version")
      .order("created_at", { ascending: true });
    if (error) { $("state-error").textContent = "Couldn't load your history: " + error.message; show("state-error", true); return; }
    rows = data;
    show("empty", rows.length === 0);
    show("has-data", rows.length > 0);
    if (rows.length) { summary(); trend(); table(); }
  }

  function summary() {
    const first = rows[0], last = rows[rows.length - 1];
    const diff = pct(last.score) - pct(first.score);
    const items = [
      [rows.length, rows.length === 1 ? "saved check" : "saved checks"],
      [pct(last.score) + "%", "latest score (" + fmtDate(last.created_at) + ")"],
      [rows.length > 1 ? (diff > 0 ? "+" : "") + diff : "–", rows.length > 1 ? "points since your first check" : "save more checks to see a trend"],
      [Math.round(last.glucose_mgdl) + "", "latest glucose (mg/dL)"],
    ];
    const box = $("summary");
    box.innerHTML = "";
    items.forEach(([big, small]) => {
      const d = document.createElement("div");
      const b = document.createElement("b"); b.textContent = big;
      const s = document.createElement("span"); s.textContent = small;
      d.append(b, s); box.append(d);
    });
  }

  function trend() {
    const W = 640, H = 260, L = 44, R = 16, T = 16, B = 40;
    const xs = rows.map((r) => new Date(r.created_at).getTime());
    const min = Math.min(...xs), max = Math.max(...xs), span = max - min || 1;
    const x = (t) => rows.length === 1 ? (L + W - R) / 2 : L + ((t - min) / span) * (W - L - R);
    const y = (s) => T + (1 - s) * (H - T - B);
    let s = "";
    [0, 0.25, 0.5, 0.75, 1].forEach((g) => {
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="var(--line)" stroke-width="1"/>' +
           '<text x="' + (L - 8) + '" y="' + (y(g) + 4) + '" font-size="11" text-anchor="end" fill="var(--muted)">' + pct(g) + '%</text>';
    });
    const cy = y(MODEL.threshold);
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + cy + '" y2="' + cy + '" stroke="var(--up)" stroke-dasharray="5 4" stroke-width="1.5"/>' +
         '<text x="' + (W - R) + '" y="' + (cy - 5) + '" font-size="10.500" text-anchor="end" fill="var(--up)">cutoff ' + pct(MODEL.threshold) + '%</text>';
    if (rows.length > 1) {
      s += '<path d="M' + rows.map((r, i) => x(xs[i]).toFixed(1) + " " + y(r.score).toFixed(1)).join(" L") +
           '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>';
    }
    rows.forEach((r, i) => {
      s += '<circle cx="' + x(xs[i]).toFixed(1) + '" cy="' + y(r.score).toFixed(1) + '" r="5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"><title>' +
           fmtDate(r.created_at, true) + ': ' + pct(r.score) + '%</title></circle>';
    });
    const labels = rows.length === 1 ? [0] : [0, rows.length - 1];
    labels.forEach((i) => {
      s += '<text x="' + x(xs[i]) + '" y="' + (H - 14) + '" font-size="11" text-anchor="' + (rows.length === 1 ? "middle" : i === 0 ? "start" : "end") +
           '" fill="var(--muted)">' + fmtDate(rows[i].created_at) + '</text>';
    });
    $("trend").innerHTML = s;
  }

  function table() {
    const tb = $("hist-table").querySelector("tbody");
    tb.innerHTML = "";
    rows.slice().reverse().forEach((r) => {
      const tr = document.createElement("tr");
      [fmtDate(r.created_at, true), pct(r.score) + "%" + (r.score >= MODEL.threshold ? " ▲" : ""),
       Math.round(r.glucose_mgdl) + " mg/dL", Number(r.bmi).toFixed(1), r.age].forEach((v) => {
        const td = document.createElement("td"); td.textContent = v; tr.append(td);
      });
      const td = document.createElement("td");
      const del = document.createElement("button");
      del.type = "button"; del.className = "linkish danger-text"; del.textContent = "Delete";
      del.setAttribute("aria-label", "Delete check from " + fmtDate(r.created_at, true));
      del.addEventListener("click", async () => {
        del.disabled = true;
        const { error } = await Auth.client.from("checks").delete().eq("id", r.id);
        if (error) { msg("Couldn't delete: " + error.message, "err"); del.disabled = false; return; }
        await load();
      });
      td.append(del); tr.append(td); tb.append(tr);
    });
  }

  // ---- download ----
  $("download").addEventListener("click", async () => {
    const { data, error } = await Auth.client.from("checks").select("*").order("created_at", { ascending: true });
    if (error) { msg("Couldn't prepare the download: " + error.message, "err"); return; }
    const payload = { exported_at: new Date().toISOString(), account_email: Auth.user.email, checks: data };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "diabetes-risk-history.json";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    msg("Downloaded " + data.length + " saved check(s).", "ok");
  });

  // ---- deletions with typed confirmation (no browser pop-ups) ----
  let pending = null;
  function ask(kind) {
    pending = kind;
    $("confirm-text").textContent = kind === "account"
      ? "This permanently deletes your account and all " + rows.length + " saved check(s). You'll be signed out."
      : "This permanently deletes all " + rows.length + " saved check(s). Your account stays.";
    $("confirm-input").value = "";
    show("confirm-box", true);
    $("confirm-input").focus();
  }
  $("del-all-start").addEventListener("click", () => ask("checks"));
  $("del-acct-start").addEventListener("click", () => ask("account"));
  $("confirm-cancel").addEventListener("click", () => { pending = null; show("confirm-box", false); });
  $("confirm-go").addEventListener("click", async () => {
    if ($("confirm-input").value.trim() !== "DELETE") { msg('Please type DELETE (in capitals) to confirm.', "err"); return; }
    $("confirm-go").disabled = true;
    if (pending === "account") {
      const { error } = await Auth.client.rpc("delete_my_account");
      if (error) { msg("Couldn't delete your account: " + error.message, "err"); $("confirm-go").disabled = false; return; }
      await Auth.client.auth.signOut();
      document.body.innerHTML = '<main class="wrap narrow"><section class="card" style="margin-top:48px"><h1 class="h1-sm">Your account has been deleted</h1>' +
        '<p>Your login and all saved checks have been removed.</p><a class="btn" href="' + Auth.page("index") + '">Back to home</a></section></main>';
      return;
    }
    const { error } = await Auth.client.from("checks").delete().eq("user_id", Auth.user.id);
    $("confirm-go").disabled = false;
    if (error) { msg("Couldn't delete: " + error.message, "err"); return; }
    show("confirm-box", false);
    msg("All saved checks deleted.", "ok");
    await load();
  });

  await start(await Auth.ready);
  document.addEventListener("auth-change", (e) => start(e.detail));
})();

// Shared account handling: creates the Supabase client (if configured), keeps track of
// the signed-in user, and renders the account links in the header (#account).
(function () {
  const cfg = window.SUPABASE_CONFIG || {};
  const enabled = !!(cfg.url && cfg.anonKey && window.supabase && window.supabase.createClient);
  const client = enabled ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
  const isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  const Auth = {
    enabled,
    client,
    user: null,
    // Clean URLs on Vercel (/history), plain files locally (history.html).
    page(name) { return isLocal ? name + ".html" : "/" + (name === "index" ? "" : name); },
    async signOut() {
      if (client) await client.auth.signOut();
      location.href = Auth.page("index");
    },
  };
  window.Auth = Auth;

  function render() {
    const slot = document.getElementById("account");
    if (!slot) return;
    slot.innerHTML = "";
    if (!enabled) return;
    if (Auth.user) {
      const hist = document.createElement("a");
      hist.className = "navlink nav-keep";
      hist.href = Auth.page("history");
      hist.textContent = "My history";
      const out = document.createElement("button");
      out.type = "button";
      out.className = "linkish";
      out.textContent = "Sign out";
      out.addEventListener("click", Auth.signOut);
      slot.append(hist, out);
    } else {
      const login = document.createElement("a");
      login.className = "navlink nav-keep";
      login.href = Auth.page("login");
      login.textContent = "Sign in";
      slot.append(login);
    }
  }

  Auth.ready = (async () => {
    if (!enabled) return null;
    const { data } = await client.auth.getSession();
    Auth.user = data.session ? data.session.user : null;
    client.auth.onAuthStateChange((_event, session) => {
      Auth.user = session ? session.user : null;
      render();
      document.dispatchEvent(new CustomEvent("auth-change", { detail: Auth.user }));
    });
    return Auth.user;
  })();

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => Auth.ready.then(render));
  else Auth.ready.then(render);
})();

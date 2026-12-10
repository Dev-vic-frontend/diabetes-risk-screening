// Supabase connection. Get both values from Supabase: Project Settings -> API.
// The anon (public) key is designed to be public; security comes from the
// row-level-security rules in supabase/schema.sql. Never put the service_role key here.
// Leave both empty to run the site without accounts.
window.SUPABASE_CONFIG = {
  url: "https://vxpfrpseatzvpxwfndqt.supabase.co",
  anonKey: "sb_publishable_yCFBdfDc-0nCIiGry_FzOA_7jpLUpWh",
};

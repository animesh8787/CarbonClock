// Sign in once per account and reuse the session (avoids the 10-logins/15-min limit).
const fs = require("fs"), path = require("path");
const CACHE = path.join(__dirname, ".sessions.json");
const API = "http://localhost:5000/api/v1";
async function tokenFor(email, password) {
  let c = {}; try { c = JSON.parse(fs.readFileSync(CACHE, "utf8")); } catch {}
  if (c[email]) {
    const me = await fetch(API + "/auth/me", { headers: { Authorization: "Bearer " + c[email].token } });
    if (me.ok) { c[email].user = (await me.json()).data.user; return c[email]; }
  }
  const r = await fetch(API + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  const j = await r.json(); if (!j.success) throw new Error("login: " + j.message);
  c[email] = { token: j.data.token, user: j.data.user }; fs.writeFileSync(CACHE, JSON.stringify(c)); return c[email];
}
async function authContext(browser, email, password, opts = {}) {
  const s = await tokenFor(email, password);
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(([t, u]) => { try { if (!localStorage.getItem("stbct_token")) { localStorage.setItem("stbct_token", t); localStorage.setItem("stbct_user", u); } } catch {} }, [s.token, JSON.stringify(s.user)]);
  return ctx;
}
module.exports = { tokenFor, authContext };

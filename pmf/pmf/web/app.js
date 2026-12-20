// OnCue: front end. Talks to Supabase directly; row-level security keeps every user's data private.
const C = window.PMF_CONFIG || {};
const T = {
  price: { e: "💰", n: "Price drop", h: "Phones, laptops, anything", ip: "Paste the product link", cl: "Alert me when the price drops below (₹)", cp: "69900", s: (a, b) => `${a} drops below ₹${b}` },
  tickets: { e: "🎟️", n: "Tickets open", h: "Movies, IPL, concerts", ip: "Paste the booking page link", cl: "City and theatre or stadium", cp: "Coimbatore, any theatre", s: (a, b) => `booking opens for ${a} in ${b}` },
  seats: { e: "💺", n: "Movie seats", h: "Seats open or cancellations", ip: "Paste the show or theatre booking link", cl: "How many seats, which show and theatre?", cp: "2 seats, evening show, Brookefields", s: (a, b) => `seats open for ${a} (${b})` },
  stock: { e: "📦", n: "Back in stock", h: "Sold out items", ip: "Paste the product link", cl: "Variant, size or colour", cp: "Black, 256 GB", s: (a, b) => `${a} (${b}) is back in stock` },
  sale: { e: "🔥", n: "Sale starts", h: "Big sale days and launches", ip: "Paste the sale or product link", cl: "Sale name or date (optional)", cp: "Big Billion Days", s: (a, b) => `the sale for ${a} goes live${b ? ` (${b})` : ""}` },
  course: { e: "🎓", n: "Course seats", h: "Enrolment, batches, fee drops", ip: "Paste the course page link", cl: "What should I watch for?", cp: "New batch opens", s: (a, b) => `${a}: ${b}` },
  slots: { e: "📝", n: "Slots & registrations", h: "Exams, visas, appointments", ip: "Paste the booking page link", cl: "Location or date range", cp: "Coimbatore, December", s: (a, b) => `a slot opens for ${a} (${b})` }
};
const ST = { push: "🔔 Push", wa: "💬 WhatsApp (soon)", alarm: "🚨 Loud alarm" };
const ERR = { too_many_alerts: "You have reached the limit of 50 alerts.", bad_link: "That link doesn’t look right. Check it and try again." };
const S = { v: "home", d: null, A: [], user: null, profile: null };
let sb;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sumOf = a => T[a.t].s(a.item || "…", a.cond || "…");
const toUI = r => ({ id: r.id, t: r.type, item: r.item, cond: r.cond, style: r.style, ready: r.ready, on: r.active, status: r.status, note: r.note, last: r.last_checked ? Date.parse(r.last_checked) : null });
const $ = id => document.getElementById(id);
const logo = () => '<picture><source srcset="assets/wordmark-dark.png" media="(prefers-color-scheme: dark)"><img class="logo" src="assets/wordmark-light.png" width="125" height="32" alt="OnCue"></picture>';

function go(v) { S.v = v; S.d = null; draw(); }
function start(t, item) { S.d = { t, item: item || "", cond: "", style: "alarm", ready: false, step: 1, err: "" }; S.v = "create"; draw(); }
function paste() { start("price", $("pl").value.trim()); }
const nav = () => `<nav><button class="${S.v !== "alerts" ? "on" : ""}" onclick="go('home')">➕ New alert</button><button class="${S.v === "alerts" ? "on" : ""}" onclick="go('alerts')">🔔 My alerts (${S.A.length})</button></nav>`;

function home() {
  return `${logo()}<h1>What are you waiting for?</h1><p class="mut">We watch it for you. You get a loud, clear alert the moment it happens.</p>
<div class="card" style="margin-top:14px"><b>Paste a link</b><input id="pl" placeholder="https://…" onkeydown="if(event.key==='Enter')paste()"><button class="btn" onclick="paste()">Track this</button></div>
<p class="mut" style="margin-top:16px">Or start from a template</p><div class="grid">${Object.entries(T).map(([k, t]) => `<button class="tile" onclick="start('${k}')"><span class="e">${t.e}</span><b>${t.n}</b><span class="mut">${t.h}</span></button>`).join("")}</div>`;
}

function create() {
  const d = S.d, t = T[d.t];
  const body = d.step === 1 ? `<h2>${t.e} What are you tracking?</h2><input value="${esc(d.item)}" placeholder="${esc(t.ip)}" oninput="S.d.item=this.value;sum()"><p class="mut" style="margin-top:6px">A link is needed so we can watch the page.</p>`
    : d.step === 2 ? `<h2>When should we alert you?</h2><p class="mut">${t.cl}</p><input value="${esc(d.cond)}" placeholder="e.g. ${esc(t.cp)}" oninput="S.d.cond=this.value;sum()">`
    : `<h2>How should we alert you?</h2><div class="chips">${Object.entries(ST).map(([k, v]) => `<button class="chip ${d.style === k ? "on" : ""}" onclick="S.d.style='${k}';draw()">${v}</button>`).join("")}</div>
<div class="card" style="margin-top:16px"><div class="row"><div><b>Ready mode</b><p class="mut">When it happens, we open the page with your choices filled in. You tap to confirm and pay. We never buy for you.</p></div><button class="sw ${d.ready ? "on" : ""}" aria-label="Ready mode" onclick="S.d.ready=!S.d.ready;draw()"></button></div></div>`;
  return `${logo()}<div class="steps">${[1, 2, 3].map(n => `<i class="${n <= d.step ? "on" : ""}"></i>`).join("")}</div>${body}
<div class="sum" id="sum"></div><div class="err" id="err">${esc(d.err)}</div>
<button class="btn" onclick="next()">${d.step === 3 ? "Start watching" : "Continue"}</button><button class="btn g" onclick="${d.step === 1 ? "go('home')" : "S.d.step--;draw()"}">Back</button>`;
}
function sum() { const e = $("sum"); if (e) e.textContent = "Alert me when " + sumOf(S.d); }

async function next() {
  const d = S.d; d.err = "";
  if (d.step === 1 && !d.item.trim()) d.err = "Tell us what to track first.";
  else if (d.step === 2 && !d.cond.trim() && d.t !== "sale") d.err = "Add one detail so we know what to watch for.";
  if (d.err) return draw();
  if (d.step < 3) { d.step++; return draw(); }
  const { error } = await sb.from("alerts").insert({ type: d.t, item: d.item.trim(), cond: d.cond.trim(), style: d.style, ready: d.ready });
  if (error) { d.err = ERR[error.message] || "Could not save. Please try again."; return draw(); }
  S.v = "alerts"; S.d = null; await refresh();
}

function settings() {
  const u = S.user || {}, ok = u.email && u.email_confirmed_at;
  return `<div class="card" style="margin-top:14px"><b>Where should alerts go?</b>
<p class="mut" style="margin-top:6px">📱 Phone: install the free <b>ntfy</b> app and subscribe to <code>${esc(S.profile?.ntfy_topic || "…")}</code></p>
<p class="mut" style="margin-top:6px">✉️ Email: ${ok ? `sending to <b>${esc(u.email)}</b>` : u.new_email ? `waiting for you to confirm <b>${esc(u.new_email)}</b>` : "add an address to get email alerts too"}</p>
${ok ? "" : `<input id="em" type="email" placeholder="you@example.com"><button class="btn g" onclick="addEmail()">Send confirmation link</button>`}<p class="mut" id="msg" style="margin-top:6px"></p></div>`;
}
async function addEmail() {
  const v = $("em").value.trim();
  if (!/^\S+@\S+\.\S+$/.test(v)) { $("msg").textContent = "Enter a valid email address."; return; }
  const { error } = await sb.auth.updateUser({ email: v }, { emailRedirectTo: location.origin });
  $("msg").textContent = error ? "Could not send the link. Try again." : "Check your inbox and tap the link.";
  if (!error) { S.user = (await sb.auth.getUser()).data.user; }
}

function alerts() {
  if (!S.A.length) return `${logo()}<h1>No alerts yet</h1><p class="mut">Start one from the home screen.</p>${settings()}`;
  const pill = a => a.status === "triggered" ? '<span class="pill ok">✓ Triggered</span>' : a.status === "needs_link" ? '<span class="pill">Needs a link</span>' : `<span class="pill ${a.on ? "ok" : ""}">${a.on ? "● Watching" : "Paused"}</span>`;
  return `${logo()}<h1>My alerts</h1><div class="list">${S.A.map(a => `<div class="card"><div class="row">${pill(a)}${a.status === "triggered" ? "" : `<button class="sw ${a.on ? "on" : ""}" aria-label="Pause or resume" onclick="tog(${a.id})"></button>`}</div>
<p style="margin-top:8px"><b>${T[a.t].e} ${esc(a.item)}</b></p><p class="mut">${esc(sumOf(a))}</p>
<p class="mut" style="margin-top:6px">${ST[a.style]}${a.ready ? " · Ready mode on" : ""}</p>
${a.note ? `<p style="margin-top:6px;font-size:14px">${esc(a.note)}</p>` : ""}${a.on && a.last ? `<p class="mut">Checked <span data-ts="${a.last}"></span>s ago</p>` : ""}
<div class="row" style="margin-top:10px;gap:8px">${a.status === "triggered" ? `<button class="chip" onclick="tog(${a.id})">Watch again</button>` : ""}<button class="chip" onclick="fire(${a.id})">Preview alert</button><button class="chip" onclick="del(${a.id})">Delete</button></div></div>`).join("")}</div>${settings()}`;
}

async function tog(id) { const a = S.A.find(x => x.id === id); await sb.from("alerts").update({ active: !a.on }).eq("id", id); refresh(); }
async function del(id) { await sb.from("alerts").delete().eq("id", id); refresh(); }

function fire(id, test = true) {
  const a = S.A.find(x => x.id === id); if (!a) return;
  $("alarm").innerHTML = `<div class="bell">${a.style === "alarm" ? "🚨" : "🔔"}</div><h1>It’s happening!</h1><p style="font-size:18px">${esc(a.note && a.status === "triggered" ? a.note : sumOf(a))}</p>
${a.ready ? `<div class="chips"><span class="chip">✓ ${esc(a.cond || "Your choices")}</span><span class="chip">✓ Page pre-filled</span></div>` : ""}
<button class="big" onclick="opened(${id})">${a.ready ? "Open booking, ready to confirm" : "Open the page now"}</button><p id="note" style="font-size:14px;opacity:.9"></p><button class="sm" onclick="$('alarm').hidden=true">Dismiss</button>`;
  $("alarm").hidden = false;
  if (test) sb.functions.invoke("send-test", { body: { alert_id: id } }).catch(() => {});
}
function opened(id) {
  const a = S.A.find(x => x.id === id), url = a?.item;
  if (url && /^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener");
  $("note").textContent = "You review and tap pay yourself. We never buy for you.";
}

async function refresh() {
  const { data, error } = await sb.from("alerts").select("*").order("id", { ascending: false });
  if (error) return;
  const prev = new Map(S.A.map(a => [a.id, a.status]));
  S.A = data.map(toUI);
  const hit = S.A.find(a => a.status === "triggered" && prev.has(a.id) && prev.get(a.id) !== "triggered");
  if ($("alarm").hidden && hit) fire(hit.id, false);
  if (S.v !== "create") draw();
  syncRealtime();
}

// Free plan allows 200 live connections, so only stay connected while the tab is visible and something is being watched.
let ch = null;
function syncRealtime() {
  const want = !document.hidden && S.A.some(a => a.on);
  if (want && !ch) ch = sb.channel("alerts").on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, refresh).subscribe();
  else if (!want && ch) { sb.removeChannel(ch); ch = null; }
}
document.addEventListener("visibilitychange", () => { if (sb) { syncRealtime(); if (!document.hidden) refresh(); } });

function draw() {
  $("app").innerHTML = (S.v === "home" ? home() : S.v === "create" ? create() : alerts()) + nav();
  if (S.v === "create") sum();
}

async function boot() {
  if (!C.SUPABASE_URL || C.SUPABASE_URL.includes("YOUR-")) { $("app").innerHTML = '<p style="padding:24px">Set your Supabase URL and key in <code>config.js</code> to get started.</p>'; return; }
  sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  try {
    let { data: { session } } = await sb.auth.getSession();
    if (!session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; session = r.data.session; }
    S.user = (await sb.auth.getUser()).data.user || session.user;
    S.profile = (await sb.from("profiles").select("ntfy_topic,email_alerts").maybeSingle()).data;
    await refresh();
    setInterval(() => { if (!document.hidden) refresh(); }, 30000); // fallback if realtime drops
  } catch (e) { $("app").innerHTML = '<p style="padding:24px">Could not start. Make sure Anonymous sign-ins are enabled in Supabase (Authentication → Sign In / Providers).</p>'; }
}
setInterval(() => document.querySelectorAll("[data-ts]").forEach(e => { e.textContent = Math.max(0, (Date.now() - e.dataset.ts) / 1000 | 0); }), 1000);
draw(); boot();

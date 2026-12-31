var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/worker.js
import html from "./index.html";
import adminHtml from "./admin.html";

// src/research.js
// c3 applies to newly recorded notices only; historical c2 consent events retain their exact wording and version.
var CONSENT_VERSION = "c3";
var CONSENT = {
  survey_admin: "We use your answers to research household purchasing needs and plan WorkersFoodClub's member-centered food purchasing, supply and fulfilment activities. Our hosting provider stores them for us. We do not sell them.",
  airtime: "If you qualify for airtime, we give your phone number to the airtime service that sends it to you. We use it for nothing else unless you tick a box below.",
  followup: "Contact me about the groceries and household items and quantities I said I need, and about specific offers that match them.",
  marketing: "Send me ongoing offers and news from WorkersFoodClub.",
  notice: "Your answers guide planning. They do not place an order, reserve stock or guarantee a price or availability. Taking part does not make you a member or give you any right, role or payment from WorkersFoodClub.",
  withdraw: "You can stop contact and withdraw these choices at any time at survey.workersfoodclub.com/optout."
};
var CHANNELS = ["whatsapp", "sms", "call"];
var WINDOWS = ["thisweek", "nextweek", "month", "unsure"];
var BASES = ["per_purchase", "per_week", "per_month"];
var STAPLES = [
  ["rice", "Rice"],
  ["oil", "Cooking oil"],
  ["eggs", "Eggs"],
  ["chicken", "Chicken or other poultry"],
  ["fish", "Fish"],
  ["meat", "Beef, goat or pork"],
  ["vegetables", "Tomatoes, onions and peppers"],
  ["tubers", "Yam, cassava or plantain"],
  ["grains", "Maize, gari or flour"],
  ["beans", "Beans or other legumes"],
  ["bread", "Bread"],
  ["sugar_tea", "Sugar, milk, tea or drinks"],
  ["tinned", "Tinned or packaged food"],
  ["cleaning", "Cleaning and laundry products"],
  ["toiletries", "Toiletries and personal care"]
];
var PLACES = [["market", "Open market"], ["supermarket", "Supermarket or shop"], ["vendor", "Street or neighbourhood vendor"], ["online", "Online or delivery"], ["wholesale", "Wholesale or bulk"]];
var FREQS = [["daily", "Every day"], ["fewweek", "A few times a week"], ["weekly", "Once a week"], ["fortnight", "Every two weeks"], ["monthly", "Once a month"], ["rarely", "Less often"], ["unsure", "Not sure"]];
var TYPES = ["institution_employee", "prospective_member", "wfc_staff", "other"];
var ENUM = {
  spend_band: ["none", "u200", "200-500", "501-1000", "o1000", "unsure", "skip"],
  difficulty: ["price", "quality", "time", "availability", "trust", "other", "none"],
  hh_size: ["1-2", "3-4", "5-6", "7+", "skip"],
  motive: ["savings", "convenience", "quality", "freshness", "reliability", "selection", "not_online"],
  barrier: ["price_total", "quality", "freshness", "delivery", "trust", "payment", "digital", "other", "none"],
  consolidate: ["yes", "maybe", "no"],
  method: ["website", "whatsapp", "other"],
  payment: ["momo", "on_receipt", "bank_card", "other", "unsure"],
  fulfil: ["pickup", "delivery", "either"],
  fulfil_window: ["weekday_am", "weekday_pm", "saturday", "sunday", "any"],
  fee_ok: ["none", "u10", "10-20", "o20", "unsure"]
};
var OTHER_KEYS = ["difficulty", "barrier", "method", "payment"];
var json = /* @__PURE__ */ __name((o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }), "json");
var normPhone = /* @__PURE__ */ __name((v) => {
  let p = String(v || "").replace(/[\s\-()]/g, "");
  if (p.startsWith("+233")) p = "0" + p.slice(4);
  else if (p.startsWith("233")) p = "0" + p.slice(3);
  return /^0[2-5]\d{8}$/.test(p) ? p : "";
}, "normPhone");
var now = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "now");
var rand = /* @__PURE__ */ __name((n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase(), "rand");
var jlist = /* @__PURE__ */ __name((s) => {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}, "jlist");
async function getCampaign(env, id) {
  const c = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ?").bind(id).first();
  return c ? { ...c, config: JSON.parse(c.config || "{}") } : null;
}
__name(getCampaign, "getCampaign");
function windowOptions(d = /* @__PURE__ */ new Date()) {
  const fmt = /* @__PURE__ */ __name((x) => x.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), "fmt");
  const day = /* @__PURE__ */ __name((x, n) => new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() + n)), "day");
  const toSun = (7 - d.getUTCDay()) % 7;
  const sun = day(d, toSun), nextMon = day(sun, 1), nextSun = day(sun, 7), month = day(d, 30);
  return [
    { key: "thisweek", label: "By " + fmt(sun) },
    { key: "nextweek", label: fmt(nextMon) + " to " + fmt(nextSun) },
    { key: "month", label: "By " + fmt(month) },
    { key: "unsure", label: "Not sure yet" }
  ];
}
__name(windowOptions, "windowOptions");
async function publicConfig(env, url) {
  const id = url.searchParams.get("c") || "employee-pilot";
  const c = await getCampaign(env, id);
  if (!c) return json({ error: "unknown campaign" }, 404);
  const rows = (await env.DB.prepare("SELECT key, name, category, pack_label, unit, price_pesewas, grades, brands FROM products WHERE active = 1 ORDER BY category, name, pack_label").all()).results;
  const offers = (await env.DB.prepare("SELECT id, product_key, pack_label, price_pesewas, fees_pesewas, fulfil_date, fulfil_mode, location FROM offers WHERE in_survey = 1 ORDER BY id DESC").all()).results;
  const products = rows.map((p) => ({
    key: p.key,
    name: p.name,
    category: p.category || "",
    pack_label: p.pack_label,
    unit: p.unit,
    price_pesewas: p.price_pesewas,
    grades: jlist(p.grades),
    brands: jlist(p.brands),
    offer: offers.find((o) => o.product_key === p.key) || null
  }));
  return json({
    campaign: { id: c.id, audience: c.audience, requires_code: !!c.requires_code, reward: !!c.reward_enabled, version: c.survey_version, status: c.status },
    staples: STAPLES,
    places: PLACES,
    freqs: FREQS,
    products,
    locations: c.config.locations || [],
    pickup_points: c.config.pickup_points || [],
    windows: windowOptions(),
    allowed_types: c.config.allowed_types || [],
    consent: { version: CONSENT_VERSION, texts: CONSENT, channels: CHANNELS }
  });
}
__name(publicConfig, "publicConfig");
function consentStatements(env, code, campaignId, body, { airtime }) {
  const t = now(), c = body.consents || {};
  const ch = JSON.stringify((Array.isArray(c.channels) ? c.channels : []).filter((x) => CHANNELS.includes(x)));
  const row = /* @__PURE__ */ __name((purpose, granted, channels) => env.DB.prepare(
    "INSERT INTO consents (response_id, purpose, granted, wording_version, wording_text, channels, source, ts, campaign_id) VALUES ((SELECT id FROM responses WHERE code = ? ORDER BY id DESC LIMIT 1),?,?,?,?,?,?,?,?)"
  ).bind(code, purpose, granted ? 1 : 0, CONSENT_VERSION, CONSENT[purpose], channels, "survey", t, campaignId), "row");
  const out = [row("survey_admin", true, "[]")];
  if (airtime) out.push(row("airtime", true, "[]"));
  out.push(row("followup", !!c.followup, c.followup ? ch : "[]"));
  out.push(row("marketing", !!c.marketing, c.marketing ? ch : "[]"));
  return out;
}
__name(consentStatements, "consentStatements");
async function submitGrocery(env, body, campaign) {
  const a = body.answers || {};
  const c = campaign, invited = !!c.requires_code;
  const code0 = invited ? String(a.code || "").trim().toUpperCase().slice(0, 16) : "P-" + rand(6);
  const reject = /* @__PURE__ */ __name((reason, flag) => finish("rejected", reason, [flag], null), "reject");
  if (c.status !== "live") return json({ status: "rejected", reason: "This survey is not open yet." });
  if (body.survey_version !== c.survey_version) return json({ status: "rejected", reason: "This survey was updated. Please reload the page and start again." });
  if (body.consent_version !== CONSENT_VERSION) return json({ status: "rejected", reason: "This survey was updated. Please reload the page and start again." });
  if (body.consents !== void 0 && (body.consents === null || typeof body.consents !== "object" || Array.isArray(body.consents) || ["followup", "marketing"].some((key) => body.consents[key] !== void 0 && typeof body.consents[key] !== "boolean") || body.consents.channels !== void 0 && (!Array.isArray(body.consents.channels) || body.consents.channels.some((channel) => !CHANNELS.includes(channel))))) return json({ status: "rejected", reason: "Please review your contact choices and try again." });
  async function finish(status, reason, flags2, extra) {
    const t = now();
    const wantsContact2 = !!(body.consents?.followup || body.consents?.marketing);
    const phone = status === "rejected" ? "" : invited || wantsContact2 ? normPhone(a.phone_norm || a.phone) : "";
    const keepName = status !== "rejected" && wantsContact2;
    const refCode = invited && status !== "rejected" ? "R-" + rand(3) : null;
    const { name, phone: _p, phone_norm, _hp, ref_in, ...rest } = a;
    try {
      const stmts = [env.DB.prepare(
        `INSERT INTO responses (ts,status,flags,code,phone,name,network,answers,intent_score,seconds_total,ms_per_screen,referred_by,ref_code,decided_at,decision_note,campaign_id,survey_version,incentivized,consent_version,respondent_type)
         VALUES (?,?,?,?,?,?,?,?,NULL,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(
        t,
        status,
        JSON.stringify(flags2),
        code0,
        phone,
        keepName ? String(name || "").slice(0, 40) : "",
        invited ? String(a.network || "").slice(0, 10) : "",
        JSON.stringify(rest).slice(0, 4e3),
        Math.round(Number(body.seconds_total) || 0),
        JSON.stringify(body.ms_per_screen || {}).slice(0, 500),
        invited ? String(ref_in || "").trim().toUpperCase().slice(0, 16) || null : null,
        refCode,
        status === "approved" ? t : null,
        status === "approved" ? "auto: eligible and clean (no reward offered)" : null,
        c.id,
        c.survey_version,
        c.reward_enabled ? 1 : 0,
        CONSENT_VERSION,
        status === "rejected" ? null : String(a.respondent_type || "")
      )];
      if (extra && status !== "rejected") {
        for (const d of extra.lines) stmts.push(env.DB.prepare(
          `INSERT INTO demand_lines (response_id, campaign_id, product_key, pack_label, unit, quantity, qty_basis, grade, brand_pref, substitution, sub_condition, price_pesewas, price_response, offer_id, offer_response, buy_window, location, created_at)
           VALUES ((SELECT id FROM responses WHERE code = ? ORDER BY id DESC LIMIT 1),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(code0, c.id, d.key, d.pack_label, d.unit, d.quantity, d.qty_basis, d.grade, d.brand_pref, d.substitution, d.sub_condition, d.price_pesewas, d.price_response, d.offer_id, d.offer_response, a.window, extra.location, t));
        stmts.push(...consentStatements(env, code0, c.id, body, { airtime: invited }));
      }
      await env.DB.batch(stmts);
    } catch (e) {
      return json({ status: "rejected", reason: "That invite code or phone number has already been used." });
    }
    const out = { status: status === "approved" ? "thanks" : status, reason };
    if (refCode) out.ref_code = refCode;
    return json(out);
  }
  __name(finish, "finish");
  if (a._hp) return reject("Your answers could not be accepted.", "honeypot");
  if (a.adult !== "yes") return reject("This survey is only for adults aged 18 and over. Thank you for your interest.", "under18");
  if (a.area_ok !== "yes") return reject("We are planning for Greater Accra first, so we can't use your answers yet. Thank you for your interest.", "outside_area");
  if (!TYPES.includes(a.respondent_type) || !(c.config.allowed_types || []).includes(a.respondent_type)) return reject("This survey is not meant for your group. Thank you for your interest.", "wrong_audience");
  const flags = [];
  if (a.respondent_type === "wfc_staff") flags.push("wfc_staff");
  if (invited) {
    if (!/^[A-Z0-9-]{4,16}$/.test(code0)) return reject("We could not find that invite code. Check the slip you were given.", "bad_code");
    if (!await env.DB.prepare("SELECT code FROM codes WHERE code = ?").bind(code0).first()) return reject("We could not find that invite code. Check the slip you were given.", "bad_code");
    if (await env.DB.prepare("SELECT 1 FROM responses WHERE code = ? AND status != 'rejected'").bind(code0).first()) return reject("That invite code has already been used.", "code_reused");
    if (!normPhone(a.phone_norm || a.phone)) return reject("A phone number is needed to send airtime. It does not look right.", "bad_phone");
    if (!["mtn", "telecel", "at"].includes(a.network)) return reject("Please choose the network for the airtime.", "bad_network");
    if (await env.DB.prepare("SELECT 1 FROM responses WHERE phone = ? AND campaign_id = ? AND status != 'rejected'").bind(normPhone(a.phone_norm || a.phone), c.id).first()) return reject("That phone number has already been used for this survey.", "phone_reused");
    const refIn = String(a.ref_in || "").trim().toUpperCase();
    if (refIn) {
      const owner = await env.DB.prepare("SELECT code FROM responses WHERE ref_code = ?").bind(refIn).first();
      if (!owner) flags.push("unknown_referral_code");
      else if (owner.code === code0) flags.push("self_referral");
      else if ((await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE referred_by = ?").bind(refIn).first()).n >= (Number(env.MAX_REFERRALS) || 2)) flags.push("referral_cap_reached");
    }
  }
  for (const [k, allowed] of Object.entries(ENUM)) if (a[k] && !allowed.includes(a[k])) return reject("Something in the form was not valid. Please reload and try again.", "bad_" + k);
  for (const k of OTHER_KEYS) if (a[k] === "other") {
    a["other_" + k] = String(a["other_" + k] || "").trim().slice(0, 80);
    if (!a["other_" + k]) return reject("Please say what 'something else' is.", "bad_other_" + k);
  } else delete a["other_" + k];
  const stapleKeys = STAPLES.map((x) => x[0]), placeKeys = PLACES.map((x) => x[0]), freqKeys = FREQS.map((x) => x[0]);
  const picked = [...new Set(String(a.buy_items || "").split(",").map((x) => x.trim()).filter(Boolean))];
  if (!picked.length || picked.some((k) => k !== "none" && !stapleKeys.includes(k)) || picked.includes("none") && picked.length > 1) return reject("Please choose the items you buy again.", "bad_buy_items");
  a.buy_items = picked.join(",");
  for (const k of stapleKeys) {
    const on = picked.includes(k);
    if (!on) {
      delete a["bw_" + k];
      delete a["bf_" + k];
      continue;
    }
    const where = [...new Set(String(a["bw_" + k] || "").split(",").map((x) => x.trim()).filter(Boolean))];
    if (!where.length || where.some((x) => !placeKeys.includes(x)) || !freqKeys.includes(a["bf_" + k])) return reject("Please say where and how often you buy each item.", "bad_buying_" + k);
    a["bw_" + k] = where.join(",");
  }
  const notOnline = a.motive === "not_online";
  const asked = notOnline ? [] : Array.isArray(body.demand) ? body.demand : [];
  const locs = c.config.locations || [], points = c.config.pickup_points || [];
  const loc = String(a.location || "");
  if (!locs.includes(loc) && loc !== "other") return reject("Please choose your area again.", "bad_location");
  let location = loc;
  if (loc === "other") {
    location = String(a.location_other || "").trim().slice(0, 60);
    if (!location) return reject("Please tell us your area.", "bad_location");
  }
  if (!notOnline) {
    if (!WINDOWS.includes(a.window)) return reject("Please say when you would first buy.", "bad_window");
    if (a.fulfil !== "delivery" && a.pickup_point && !points.some((p) => p.name === a.pickup_point)) return reject("Please choose a pickup point again.", "bad_pickup");
  } else a.window = "unsure";
  if (asked.length > 3 || new Set(asked.map((d) => d.product_key)).size !== asked.length) return reject("Please choose up to three different items.", "bad_items");
  const lines = [];
  for (const d of asked) {
    const p = await env.DB.prepare("SELECT key, pack_label, unit, price_pesewas, grades, brands FROM products WHERE key = ? AND active = 1").bind(String(d.product_key)).first();
    const q = Number(d.quantity);
    const grades = jlist(p?.grades), brands = jlist(p?.brands);
    const bad = !p || !Number.isInteger(q) || q < 1 || q > 50 || !BASES.includes(d.qty_basis) || !(["yes", "maybe", "no"].includes(d.price_response) || d.offer_id && d.price_response === "na") || !["yes", "no", "conditional"].includes(d.substitution) || (grades.length ? ![...grades, "any"].includes(d.grade) : d.grade) || (brands.length ? ![...brands, "any"].includes(d.brand_pref) : d.brand_pref);
    if (bad) return reject("Please check the items and quantities and try again.", "bad_items");
    const sub_condition = d.substitution === "conditional" ? String(d.sub_condition || "").trim().slice(0, 120) : "";
    if (d.substitution === "conditional" && !sub_condition) return reject("Please say when a substitute would be fine.", "bad_items");
    let offer_id = null, offer_response = null;
    if (d.offer_id) {
      const o = await env.DB.prepare("SELECT id FROM offers WHERE id = ? AND product_key = ? AND in_survey = 1").bind(Number(d.offer_id), p.key).first();
      if (!o || !["yes", "maybe", "no"].includes(d.offer_response)) return reject("Please check the items and quantities and try again.", "bad_items");
      offer_id = o.id;
      offer_response = d.offer_response;
    }
    lines.push({ ...p, quantity: q, qty_basis: d.qty_basis, grade: d.grade || "", brand_pref: d.brand_pref || "", substitution: d.substitution, sub_condition, price_response: d.price_response, offer_id, offer_response });
  }
  const wantsContact = !!(body.consents?.followup || body.consents?.marketing);
  if (!invited && wantsContact) {
    if (!normPhone(a.phone_norm || a.phone) || !CHANNELS.includes((body.consents.channels || [])[0])) return reject("To be contacted we need a Ghana phone number and how you prefer to be reached.", "bad_contact");
  }
  if (invited && wantsContact && !CHANNELS.includes((body.consents.channels || [])[0])) return reject("Please choose how you would like to be reached.", "bad_contact");
  if ((Number(body.seconds_total) || 0) < 45) flags.push("too_fast");
  if (!invited && wantsContact) {
    const dup = await env.DB.prepare("SELECT 1 FROM responses WHERE campaign_id = ? AND phone = ? AND status != 'rejected'").bind(c.id, normPhone(a.phone_norm || a.phone)).first();
    if (dup) flags.push("shared_phone_or_repeat");
  }
  a.phone_norm = normPhone(a.phone_norm || a.phone);
  const clean = !flags.length;
  return finish(invited ? clean ? "pending" : "review" : clean ? "approved" : "review", "", flags, { lines, location });
}
__name(submitGrocery, "submitGrocery");

// src/planning.js
var now2 = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "now");
var num = /* @__PURE__ */ __name((v) => v === null || v === void 0 || v === "" || !Number.isFinite(Number(v)) ? null : Number(v), "num");
var int = /* @__PURE__ */ __name((v) => num(v) === null ? null : Math.max(0, Math.round(num(v))), "int");
var audit = /* @__PURE__ */ __name((env, action, detail) => env.DB.prepare("INSERT INTO audit (ts, action, detail) VALUES (?,?,?)").bind(now2(), action, JSON.stringify(detail)).run(), "audit");
var csvCell = /* @__PURE__ */ __name((v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}, "csvCell");
var csv = /* @__PURE__ */ __name((head, rows) => [head.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n") + "\n", "csv");
var median = /* @__PURE__ */ __name((a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}, "median");
var LOW_BASE_HIGH = ["low", "base", "high"];
async function listProducts(env) {
  return json({ rows: (await env.DB.prepare("SELECT * FROM products ORDER BY name, pack_label").all()).results });
}
__name(listProducts, "listProducts");
async function saveProduct(env, b) {
  const key = String(b.key || "").trim().toLowerCase();
  const price = Math.round(Number(b.price_ghs) * 100);
  if (!/^[a-z0-9-]{2,40}$/.test(key)) return json({ error: "key: 2-40 letters, numbers or dashes" }, 400);
  if (!String(b.name || "").trim() || !String(b.pack_label || "").trim() || !String(b.unit || "").trim()) return json({ error: "name, pack size and unit are required" }, 400);
  if (!Number.isInteger(price) || price <= 0) return json({ error: "price must be more than 0" }, 400);
  const list = /* @__PURE__ */ __name((v) => JSON.stringify((Array.isArray(v) ? v : String(v || "").split(",")).map((x) => String(x).trim().slice(0, 30)).filter(Boolean).slice(0, 8)), "list");
  await env.DB.prepare(`INSERT INTO products (key,name,category,pack_label,unit,price_pesewas,active,grades,brands,stock_qty,outstanding_qty,lead_time_days,min_order_qty,shelf_life_days,unit_cost_pesewas,capacity_per_order,storage_capacity,seasonality,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET name=excluded.name, category=excluded.category, pack_label=excluded.pack_label, unit=excluded.unit, price_pesewas=excluded.price_pesewas, active=excluded.active,
        grades=excluded.grades, brands=excluded.brands, stock_qty=excluded.stock_qty, outstanding_qty=excluded.outstanding_qty, lead_time_days=excluded.lead_time_days, min_order_qty=excluded.min_order_qty,
        shelf_life_days=excluded.shelf_life_days, unit_cost_pesewas=excluded.unit_cost_pesewas, capacity_per_order=excluded.capacity_per_order, storage_capacity=excluded.storage_capacity,
        seasonality=excluded.seasonality, updated_at=excluded.updated_at`).bind(
    key,
    String(b.name).trim().slice(0, 60),
    String(b.category || "").trim().slice(0, 30),
    String(b.pack_label).trim().slice(0, 40),
    String(b.unit).trim().slice(0, 20),
    price,
    b.active ? 1 : 0,
    list(b.grades),
    list(b.brands),
    int(b.stock_qty),
    int(b.outstanding_qty),
    int(b.lead_time_days),
    int(b.min_order_qty),
    int(b.shelf_life_days),
    num(b.unit_cost_ghs) === null ? null : Math.round(num(b.unit_cost_ghs) * 100),
    int(b.capacity_per_order),
    int(b.storage_capacity),
    String(b.seasonality || "").slice(0, 100) || null,
    now2()
  ).run();
  await audit(env, "product", { key, price_pesewas: price, active: !!b.active });
  return json({ ok: true });
}
__name(saveProduct, "saveProduct");
async function listCampaigns(env) {
  const rows = (await env.DB.prepare(`SELECT c.*, (SELECT COUNT(*) FROM responses r WHERE r.campaign_id = c.id) AS responses,
      (SELECT COUNT(*) FROM responses r WHERE r.campaign_id = c.id AND r.status = 'approved' AND r.excluded = 0) AS counted FROM campaigns c ORDER BY c.created_at`).all()).results;
  return json({ rows: rows.map((c) => ({ ...c, config: JSON.parse(c.config || "{}") })) });
}
__name(listCampaigns, "listCampaigns");
async function updateCampaign(env, b) {
  const c = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ?").bind(String(b.id || "")).first();
  if (!c) return json({ error: "unknown campaign" }, 404);
  const config2 = JSON.parse(c.config || "{}");
  if (Array.isArray(b.locations)) config2.locations = b.locations.map((x) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 40);
  if (Array.isArray(b.pickup_points)) config2.pickup_points = b.pickup_points.map((x) => ({ name: String(x.name || "").trim().slice(0, 60), area: String(x.area || "").trim().slice(0, 60) })).filter((x) => x.name).slice(0, 40);
  let status = c.status;
  if (b.status !== void 0) {
    if (!["draft", "live", "closed"].includes(b.status)) return json({ error: "status must be draft, live or closed" }, 400);
    if (b.status === "live" && c.audience === "prospect") {
      const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE active = 1").first()).n;
      if (!n) return json({ error: "Add at least one active item to the catalog before opening this survey." }, 409);
      if (!(config2.locations || []).length) return json({ error: "Add at least one area before opening this survey." }, 409);
    }
    status = b.status;
  }
  await env.DB.prepare("UPDATE campaigns SET status = ?, config = ? WHERE id = ?").bind(status, JSON.stringify(config2), c.id).run();
  await audit(env, "campaign", { id: c.id, status, locations: (config2.locations || []).length });
  return json({ ok: true, status });
}
__name(updateCampaign, "updateCampaign");
async function saveScenario(env, b) {
  const camp = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ?").bind(String(b.campaign || "")).first();
  if (!camp) return json({ error: "unknown campaign" }, 404);
  const r = {};
  for (const k of ["low", "base", "high"]) {
    const v = num(b[k]);
    if (v !== null && (v < 0 || v > 1)) return json({ error: k + " must be between 0 and 1" }, 400);
    r[k] = v;
  }
  const note = String(b.note || "").trim().slice(0, 300);
  if (!note) return json({ error: "Say why you chose these rates. Anyone reading the forecast later will want to know." }, 400);
  await env.DB.prepare("INSERT INTO scenarios (campaign_id, low, base, high, note, ts) VALUES (?,?,?,?,?,?)").bind(camp.id, r.low, r.base, r.high, note, now2()).run();
  await audit(env, "scenario", { campaign: camp.id, ...r, note });
  return json({ ok: true });
}
__name(saveScenario, "saveScenario");
async function otherAnswers(env, url) {
  const id = url.searchParams.get("campaign") || "prospect-research";
  const rows = (await env.DB.prepare("SELECT answers FROM responses WHERE campaign_id = ? AND status != 'rejected' AND answers LIKE '%other\\_%' ESCAPE '\\'").bind(id).all()).results;
  const tally = {};
  for (const r of rows) {
    let a = {};
    try {
      a = JSON.parse(r.answers);
    } catch {
    }
    for (const [k, v] of Object.entries(a)) if (k.startsWith("other_") && v) {
      const key = k + ": " + String(v).toLowerCase().slice(0, 80);
      tally[key] = (tally[key] || 0) + 1;
    }
  }
  return json({ rows: Object.entries(tally).map(([k, n]) => ({ answer: k, n })).sort((x, y) => y.n - x.n).slice(0, 100) });
}
__name(otherAnswers, "otherAnswers");
async function demand(env, url) {
  const id = url.searchParams.get("campaign") || "prospect-research";
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ?").bind(id).first();
  if (!camp) return json({ error: "unknown campaign" }, 404);
  let rates = {}, saved = null;
  const typed = LOW_BASE_HIGH.some((k) => url.searchParams.get(k) !== null && url.searchParams.get(k) !== "");
  for (const k of LOW_BASE_HIGH) {
    const v = num(url.searchParams.get(k));
    if (v !== null) {
      if (v < 0 || v > 1) return json({ error: k + " must be between 0 and 1" }, 400);
      rates[k] = v;
    }
  }
  if (!typed) {
    saved = await env.DB.prepare("SELECT * FROM scenarios WHERE campaign_id = ? ORDER BY id DESC LIMIT 1").bind(id).first();
    if (saved) {
      for (const k of LOW_BASE_HIGH) if (saved[k] !== null) rates[k] = saved[k];
    }
  }
  const counted = "r.campaign_id = ? AND r.status = 'approved' AND r.excluded = 0 AND COALESCE(r.respondent_type,'') != 'wfc_staff' AND r.survey_version != 'v1'";
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM responses r WHERE ${counted}`).bind(id).first()).n;
  const l1 = (await env.DB.prepare(`SELECT COUNT(DISTINCT r.id) AS n FROM responses r JOIN demand_lines d ON d.response_id = r.id WHERE ${counted}`).bind(id).first()).n;
  const l2 = (await env.DB.prepare(`SELECT COUNT(DISTINCT d.response_id) AS n FROM demand_lines d JOIN responses r ON r.id = d.response_id WHERE ${counted} AND d.buy_window != 'unsure'`).bind(id).first()).n;
  const offerYes = (await env.DB.prepare(`SELECT COUNT(DISTINCT d.response_id) AS n FROM demand_lines d JOIN responses r ON r.id = d.response_id WHERE ${counted} AND d.offer_response = 'yes'`).bind(id).first()).n;
  const l3 = await env.DB.prepare(`SELECT COUNT(DISTINCT rc.response_id) AS n, MAX(rc.ts) AS last FROM reconfirmations rc JOIN responses r ON r.id = rc.response_id WHERE rc.confirmed = 1 AND ${counted}`).bind(id).first();
  const l4 = await env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(o.quantity),0) AS units FROM orders o JOIN responses r ON r.id = o.response_id WHERE ${counted}`).bind(id).first();
  const unlinked = (await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE response_id IS NULL").first()).n;
  const groups = (await env.DB.prepare(`SELECT d.product_key, d.pack_label, d.unit, d.price_pesewas, d.qty_basis, d.grade, d.location, d.buy_window,
      COUNT(DISTINCT d.response_id) AS respondents, SUM(d.quantity) AS stated_qty,
      SUM(d.price_response = 'yes') AS price_yes, SUM(d.price_response = 'maybe') AS price_maybe, SUM(d.price_response = 'no') AS price_no,
      SUM(d.offer_response = 'yes') AS offer_yes, SUM(d.offer_response = 'maybe') AS offer_maybe, SUM(d.offer_response = 'no') AS offer_no,
      SUM(d.substitution = 'yes') AS sub_yes, SUM(d.substitution = 'conditional') AS sub_cond,
      SUM(r.incentivized) AS incentivized, SUM(r.phone = '') AS anonymous, group_concat(r.ts) AS tss, MIN(r.ts) AS newest_ts, MAX(r.ts) AS latest_ts
    FROM demand_lines d JOIN responses r ON r.id = d.response_id WHERE ${counted}
    GROUP BY d.product_key, d.pack_label, d.unit, d.price_pesewas, d.qty_basis, d.grade, d.location, d.buy_window ORDER BY stated_qty DESC`).bind(id).all()).results;
  const nowTs = now2(), rows = [];
  for (const g of groups) {
    const re = await env.DB.prepare(`SELECT COUNT(DISTINCT rc.response_id) AS n, MAX(rc.ts) AS last FROM reconfirmations rc JOIN offers o ON o.id = rc.offer_id
        JOIN demand_lines d ON d.response_id = rc.response_id AND d.product_key = o.product_key JOIN responses r ON r.id = rc.response_id
      WHERE rc.confirmed = 1 AND o.product_key = ? AND d.qty_basis = ? AND d.grade = ? AND d.location IS ? AND d.buy_window = ? AND ${counted}`).bind(g.product_key, g.qty_basis, g.grade, g.location, g.buy_window, id).first();
    const ord = await env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(o.quantity),0) AS units FROM orders o
      WHERE o.product_key = ? AND o.response_id IN (SELECT d.response_id FROM demand_lines d JOIN responses r ON r.id = d.response_id
        WHERE d.product_key = ? AND d.qty_basis = ? AND d.grade = ? AND d.location IS ? AND d.buy_window = ? AND ${counted})`).bind(g.product_key, g.product_key, g.qty_basis, g.grade, g.location, g.buy_window, id).first();
    const ages = String(g.tss || "").split(",").map((t) => (nowTs - Number(t)) / 86400);
    const answered = g.price_yes + g.price_maybe + g.price_no, offered = g.offer_yes + g.offer_maybe + g.offer_no;
    const intent = g.buy_window !== "unsure";
    rows.push({
      product_key: g.product_key,
      pack_label: g.pack_label,
      unit: g.unit,
      price_pesewas: g.price_pesewas,
      qty_basis: g.qty_basis,
      grade: g.grade || "",
      location: g.location || "(not given)",
      buy_window: g.buy_window,
      state: intent ? "intent" : "preference",
      respondents: g.respondents,
      stated_qty: g.stated_qty,
      price_yes: g.price_yes,
      price_maybe: g.price_maybe,
      price_no: g.price_no,
      price_acceptance: answered ? g.price_yes / answered : null,
      offer_yes: g.offer_yes,
      offer_answered: offered,
      offer_acceptance: offered ? g.offer_yes / offered : null,
      substitution_ok: g.sub_yes,
      substitution_conditional: g.sub_cond,
      median_age_days: Math.round(median(ages) * 10) / 10,
      oldest_age_days: Math.round((nowTs - g.newest_ts) / 86400 * 10) / 10,
      last_reconfirmed: re.last || null,
      reconfirmed: re.n,
      incentivized: g.incentivized,
      anonymous: g.anonymous,
      orders: ord.n,
      ordered_units: ord.units,
      // Scenarios apply only to single-purchase quantities. Per-week and per-month figures need a cycle assumption this tool does not guess.
      scenario_units: intent && g.qty_basis === "per_purchase" ? Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, Math.round(g.stated_qty * v * 10) / 10])) : {}
    });
  }
  const dupDeclined = (await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE campaign_id = ? AND excluded = 1").bind(id).first()).n;
  const dupWaiting = (await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE campaign_id = ? AND status = 'review' AND flags LIKE '%shared_phone_or_repeat%'").bind(id).first()).n;
  const staff = (await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE campaign_id = ? AND respondent_type = 'wfc_staff' AND status != 'rejected'").bind(id).first()).n;
  const historical = (await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE campaign_id = ? AND survey_version = 'v1' AND status != 'rejected'").bind(id).first()).n;
  const anonymous = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM responses r WHERE ${counted} AND r.phone = ''`).bind(id).first()).n;
  const incentivized = (await env.DB.prepare(`SELECT COALESCE(SUM(r.incentivized),0) AS n FROM responses r WHERE ${counted}`).bind(id).first()).n;
  const types = (await env.DB.prepare(`SELECT r.respondent_type AS t, COUNT(*) AS n FROM responses r WHERE ${counted} GROUP BY 1`).bind(id).all()).results;
  const prods = (await env.DB.prepare("SELECT * FROM products").all()).results;
  const supply = [];
  for (const p of prods) {
    const mine = rows.filter((r) => r.product_key === p.key && r.state === "intent");
    if (!mine.length) continue;
    const byBasis = {};
    for (const r of mine) byBasis[r.qty_basis] = (byBasis[r.qty_basis] || 0) + r.stated_qty;
    const single = byBasis.per_purchase || 0;
    const scen = Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, Math.round(single * v * 10) / 10]));
    const missing = [
      ["stock_qty", "stock on hand"],
      ["outstanding_qty", "quantity already on order"],
      ["lead_time_days", "supplier lead time"],
      ["min_order_qty", "minimum purchase"],
      ["shelf_life_days", "shelf life"],
      ["unit_cost_pesewas", "landed unit cost"],
      ["storage_capacity", "storage capacity"],
      ["capacity_per_order", "delivery or pickup capacity"],
      ["seasonality", "seasonality"]
    ].filter(([f]) => p[f] === null || p[f] === "").map(([, l]) => l);
    supply.push({
      product_key: p.key,
      name: p.name,
      pack_label: p.pack_label,
      unit: p.unit,
      stated_by_basis: byBasis,
      scenario_units: scen,
      stock_qty: p.stock_qty,
      outstanding_qty: p.outstanding_qty,
      lead_time_days: p.lead_time_days,
      min_order_qty: p.min_order_qty,
      shelf_life_days: p.shelf_life_days,
      storage_capacity: p.storage_capacity,
      capacity_per_order: p.capacity_per_order,
      seasonality: p.seasonality,
      contribution_pct: p.unit_cost_pesewas === null ? null : Math.round((p.price_pesewas - p.unit_cost_pesewas) / p.price_pesewas * 1e3) / 10,
      meets_minimum: p.min_order_qty === null || !Object.keys(rates).length ? null : Object.fromEntries(Object.entries(scen).map(([k, v]) => [k, v >= p.min_order_qty])),
      within_capacity: p.capacity_per_order === null || !Object.keys(rates).length ? null : Object.fromEntries(Object.entries(scen).map(([k, v]) => [k, v <= p.capacity_per_order])),
      missing
    });
  }
  const caveats = [];
  if (camp.audience === "employee") caveats.push("This is an invited, airtime-incentivized cohort of institution employees. It shows what these households say, not demand across the market.");
  else caveats.push("Respondents chose to take part, so this is a self-selected sample and may over-represent people already interested.");
  if (incentivized > 0) caveats.push(`${incentivized} of ${total} counted responses were collected under an airtime offer.`);
  caveats.push("Stated quantities are what people say they might buy. They are not orders, reservations or a purchasing requirement.");
  caveats.push("No reliable household identifier is collected, so people are counted as respondents, not households. Two members of one household may both have answered.");
  if (!Object.keys(rates).length) caveats.push("No conversion assumptions entered, so no scenario figures are shown.");
  if (historical) caveats.push(`${historical} earlier responses came from the old workplace-meal survey. They are kept as they were and are not counted here.`);
  return json({
    campaign: { id: camp.id, name: camp.name, audience: camp.audience, version: camp.survey_version },
    assumptions: rates,
    assumptions_saved: saved ? { note: saved.note, ts: saved.ts } : null,
    caveats,
    ladder: { covered_here: ["preference", "intent", "offer-specific answer", "reconfirmation (recorded)", "actual orders (imported)"], not_covered: ["request", "reservation", "qualified commitment", "allocation", "fulfilment"] },
    levels: { counted_responses: total, preference: l1, intent: l2, offer_yes: offerYes, reconfirmed: l3.n, last_reconfirmed: l3.last || null, orders: { respondents_linked_orders: l4.n, units: l4.units, unlinked_orders: unlinked } },
    sample: { respondent_types: Object.fromEntries(types.map((t) => [t.t || "unknown", t.n])), anonymous, identified_households: null, incentivized },
    exclusions: { duplicates_declined: dupDeclined, duplicates_waiting_for_review: dupWaiting, wfc_staff: staff, historical_meal_survey: historical },
    rows,
    supply
  });
}
__name(demand, "demand");
async function demandCsv(env, url) {
  const id = url.searchParams.get("campaign") || "prospect-research";
  const rows = (await env.DB.prepare(`SELECT d.response_id, r.survey_version, r.respondent_type, r.incentivized, d.product_key, d.pack_label, d.unit, d.grade, d.brand_pref, d.quantity, d.qty_basis, d.substitution, d.sub_condition,
      d.price_pesewas, d.price_response, d.offer_id, d.offer_response, d.buy_window, d.location, d.created_at
    FROM demand_lines d JOIN responses r ON r.id = d.response_id WHERE d.campaign_id = ? AND r.status = 'approved' AND r.excluded = 0 ORDER BY d.id`).bind(id).all()).results;
  await audit(env, "demand-export", { campaign: id, rows: rows.length });
  return new Response(
    csv(
      ["response_id", "survey_version", "respondent_type", "incentivized", "product", "pack", "unit", "grade", "brand_preference", "quantity", "quantity_basis", "substitution", "substitution_condition", "price_ghs_shown", "price_answer", "offer_id", "offer_answer", "buy_window", "area", "created"],
      rows.map((r) => [r.response_id, r.survey_version, r.respondent_type, r.incentivized, r.product_key, r.pack_label, r.unit, r.grade, r.brand_pref, r.quantity, r.qty_basis, r.substitution, r.sub_condition, r.price_pesewas / 100, r.price_response, r.offer_id, r.offer_response, r.buy_window, r.location, new Date(r.created_at * 1e3).toISOString().slice(0, 10)])
    ),
    { headers: { "Content-Type": "text/csv", "Cache-Control": "no-store" } }
  );
}
__name(demandCsv, "demandCsv");
async function createOffer(env, b) {
  const p = await env.DB.prepare("SELECT key, pack_label, price_pesewas FROM products WHERE key = ?").bind(String(b.product_key || "")).first();
  if (!p) return json({ error: "unknown item" }, 400);
  const price = b.price_ghs !== void 0 ? Math.round(Number(b.price_ghs) * 100) : p.price_pesewas;
  const fees = b.fees_ghs !== void 0 && b.fees_ghs !== "" ? Math.round(Number(b.fees_ghs) * 100) : 0;
  if (!Number.isInteger(price) || price <= 0) return json({ error: "price must be more than 0" }, 400);
  if (!Number.isInteger(fees) || fees < 0) return json({ error: "fees can't be negative" }, 400);
  if (b.buy_window && !WINDOWS.includes(b.buy_window)) return json({ error: "bad window" }, 400);
  if (b.fulfil_date && !/^\d{4}-\d{2}-\d{2}$/.test(b.fulfil_date)) return json({ error: "date must look like 2027-01-16" }, 400);
  if (b.in_survey && (!b.fulfil_date || !["pickup", "delivery"].includes(b.fulfil_mode))) return json({ error: "An offer shown in the survey needs a proposed date and pickup or delivery, so people see exactly what they are answering." }, 400);
  if (b.in_survey) await env.DB.prepare("UPDATE offers SET in_survey = 0 WHERE product_key = ?").bind(p.key).run();
  const r = await env.DB.prepare("INSERT INTO offers (product_key, pack_label, price_pesewas, fees_pesewas, fulfil_date, fulfil_mode, in_survey, buy_window, location, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(p.key, p.pack_label, price, fees, b.fulfil_date || null, b.fulfil_mode || null, b.in_survey ? 1 : 0, b.buy_window || null, String(b.location || "").slice(0, 60) || null, String(b.note || "").slice(0, 200), now2()).run();
  await audit(env, "offer", { id: r.meta.last_row_id, product: p.key, price_pesewas: price, fees_pesewas: fees, in_survey: !!b.in_survey });
  return json({ id: r.meta.last_row_id });
}
__name(createOffer, "createOffer");
async function offerSurvey(env, b) {
  const o = await env.DB.prepare("SELECT id, product_key, fulfil_date, fulfil_mode FROM offers WHERE id = ?").bind(Number(b.id)).first();
  if (!o) return json({ error: "unknown offer" }, 404);
  if (b.in_survey && (!o.fulfil_date || !o.fulfil_mode)) return json({ error: "Add a proposed date and pickup or delivery first." }, 409);
  if (b.in_survey) await env.DB.prepare("UPDATE offers SET in_survey = 0 WHERE product_key = ?").bind(o.product_key).run();
  await env.DB.prepare("UPDATE offers SET in_survey = ? WHERE id = ?").bind(b.in_survey ? 1 : 0, o.id).run();
  await audit(env, "offer-survey", { id: o.id, in_survey: !!b.in_survey });
  return json({ ok: true });
}
__name(offerSurvey, "offerSurvey");
async function listOffers(env) {
  return json({ rows: (await env.DB.prepare("SELECT * FROM offers ORDER BY id DESC LIMIT 50").all()).results });
}
__name(listOffers, "listOffers");
async function reconfirm(env, b) {
  const offer = await env.DB.prepare("SELECT id FROM offers WHERE id = ?").bind(Number(b.offer_id)).first();
  if (!offer) return json({ error: "unknown offer" }, 400);
  const phones = [...new Set((Array.isArray(b.phones) ? b.phones : []).map(normPhone).filter(Boolean))].slice(0, 500);
  const t = now2(), matched = [], unmatched = [];
  for (const ph of phones) {
    const r = await env.DB.prepare("SELECT MAX(id) AS id FROM responses WHERE phone = ? AND status = 'approved' AND excluded = 0 AND survey_version != 'v1'").bind(ph).first();
    if (!r || !r.id) {
      unmatched.push(ph);
      continue;
    }
    await env.DB.prepare("INSERT INTO reconfirmations (offer_id, response_id, confirmed, ts) VALUES (?,?,?,?) ON CONFLICT(offer_id, response_id) DO UPDATE SET confirmed = excluded.confirmed, ts = excluded.ts").bind(offer.id, r.id, b.confirmed === false ? 0 : 1, t).run();
    matched.push(ph);
  }
  await audit(env, "reconfirm", { offer: offer.id, matched: matched.length, unmatched: unmatched.length });
  return json({ matched: matched.length, unmatched });
}
__name(reconfirm, "reconfirm");
async function importOrders(env, b) {
  const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 500);
  let added = 0, skipped = 0;
  for (const o of rows) {
    const ref = String(o.external_ref || "").slice(0, 60), qty = Number(o.quantity), phone = normPhone(o.phone);
    if (!ref || !Number.isInteger(qty) || qty < 1 || !String(o.product_key || "")) {
      skipped++;
      continue;
    }
    const resp = phone ? await env.DB.prepare("SELECT MAX(id) AS id FROM responses WHERE phone = ? AND status = 'approved' AND excluded = 0 AND survey_version != 'v1'").bind(phone).first() : null;
    const r = await env.DB.prepare("INSERT OR IGNORE INTO orders (external_ref, response_id, phone, product_key, quantity, amount_pesewas, ts) VALUES (?,?,?,?,?,?,?)").bind(ref, resp?.id || null, phone || null, String(o.product_key), qty, o.amount_ghs === void 0 ? null : Math.round(Number(o.amount_ghs) * 100), now2()).run();
    r.meta.changes ? added++ : skipped++;
  }
  await audit(env, "orders-import", { added, skipped });
  return json({ added, skipped });
}
__name(importOrders, "importOrders");
async function suppress(env, b) {
  const phone = normPhone(b.phone);
  if (!phone) return json({ error: "enter a Ghana phone number" }, 400);
  const t = now2();
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO suppression (phone, reason, source, ts) VALUES (?,?,?,?)").bind(phone, String(b.reason || "added by admin").slice(0, 100), "admin", t),
    env.DB.prepare(`INSERT INTO consents (response_id, purpose, granted, wording_version, wording_text, channels, source, ts)
      SELECT r.id, p.purpose, 0, 'c1', 'Withdrawn by an admin on the person''s request', '[]', 'admin', ? FROM responses r, (SELECT 'followup' AS purpose UNION SELECT 'marketing') p WHERE r.phone = ?`).bind(t, phone)
  ]);
  await audit(env, "suppress", { phone_last4: phone.slice(-4) });
  return json({ ok: true });
}
__name(suppress, "suppress");
var FOOTER = "\nTo stop messages: reply STOP or visit survey.workersfoodclub.com/optout";
var OFFER_NOTE = "\nThis is not an order. Nothing is reserved until you confirm.";
var minDays = /* @__PURE__ */ __name((env) => Number(env.OUTREACH_MIN_DAYS) > 0 ? Number(env.OUTREACH_MIN_DAYS) : 14, "minDays");
async function audience(env, d) {
  const since = now2() - minDays(env) * 86400;
  const rows = (await env.DB.prepare(`SELECT r.id, r.phone, r.name,
      (SELECT granted FROM consents c WHERE c.response_id = r.id AND c.purpose = ? ORDER BY c.id DESC LIMIT 1) AS consented,
      (SELECT channels FROM consents c WHERE c.response_id = r.id AND c.purpose = ? ORDER BY c.id DESC LIMIT 1) AS channels,
      EXISTS (SELECT 1 FROM suppression s WHERE s.phone = r.phone) AS suppressed,
      EXISTS (SELECT 1 FROM contact_log cl WHERE cl.phone = r.phone AND cl.ts > ?) AS recent,
      EXISTS (SELECT 1 FROM demand_lines dl WHERE dl.response_id = r.id AND (? IS NULL OR dl.product_key = ?) AND (? IS NULL OR dl.location = ?) AND (? IS NULL OR dl.buy_window = ?)) AS matches
    FROM responses r WHERE r.campaign_id = ? AND r.status = 'approved' AND r.excluded = 0 ORDER BY r.id`).bind(d.purpose, d.purpose, since, d.product_key, d.product_key, d.location, d.location, d.buy_window, d.buy_window, d.campaign_id).all()).results;
  const out = { considered: rows.length, no_phone: 0, no_consent: 0, channel_not_allowed: 0, suppressed: 0, contacted_recently: 0, not_in_segment: 0, same_phone_again: 0, eligible: [] };
  const seen = /* @__PURE__ */ new Set();
  for (const r of rows) {
    if (!r.phone) {
      out.no_phone++;
      continue;
    }
    if (r.consented !== 1) {
      out.no_consent++;
      continue;
    }
    let ch = [];
    try {
      ch = JSON.parse(r.channels || "[]");
    } catch {
    }
    if (!ch.includes(d.channel)) {
      out.channel_not_allowed++;
      continue;
    }
    if (r.suppressed) {
      out.suppressed++;
      continue;
    }
    if (r.recent) {
      out.contacted_recently++;
      continue;
    }
    if (!r.matches && (d.product_key || d.location || d.buy_window)) {
      out.not_in_segment++;
      continue;
    }
    if (seen.has(r.phone)) {
      out.same_phone_again++;
      continue;
    }
    seen.add(r.phone);
    out.eligible.push({ id: r.id, phone: r.phone, name: r.name });
  }
  return out;
}
__name(audience, "audience");
var cleanDraft = /* @__PURE__ */ __name((b) => ({
  purpose: b.purpose,
  campaign_id: String(b.campaign_id || "prospect-research"),
  product_key: b.product_key || null,
  location: b.location || null,
  buy_window: b.buy_window || null,
  channel: b.channel
}), "cleanDraft");
async function outreachPreview(env, b) {
  const d = cleanDraft(b);
  if (!["followup", "marketing"].includes(d.purpose) || !CHANNELS.includes(d.channel)) return json({ error: "choose a purpose and a channel" }, 400);
  const a = await audience(env, d);
  const { eligible, ...counts } = a;
  return json({ eligible: eligible.length, excluded: counts });
}
__name(outreachPreview, "outreachPreview");
async function createDraft(env, b) {
  const d = cleanDraft(b);
  const msg = String(b.message || "").trim();
  if (!["followup", "marketing"].includes(d.purpose) || !CHANNELS.includes(d.channel)) return json({ error: "choose a purpose and a channel" }, 400);
  if (!msg || msg.length > 400) return json({ error: "write a message of up to 400 characters" }, 400);
  if (!String(b.name || "").trim()) return json({ error: "give the draft a name" }, 400);
  let offerId = null;
  if (b.offer_id) {
    const o = await env.DB.prepare("SELECT id FROM offers WHERE id = ?").bind(Number(b.offer_id)).first();
    if (!o) return json({ error: "unknown offer" }, 400);
    offerId = o.id;
  }
  const r = await env.DB.prepare(`INSERT INTO outreach_drafts (name,purpose,campaign_id,product_key,location,buy_window,channel,offer_id,message,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,'draft',?)`).bind(String(b.name).trim().slice(0, 60), d.purpose, d.campaign_id, d.product_key, d.location, d.buy_window, d.channel, offerId, msg, now2()).run();
  await audit(env, "draft", { id: r.meta.last_row_id, purpose: d.purpose });
  return json({ id: r.meta.last_row_id });
}
__name(createDraft, "createDraft");
var finalMessage = /* @__PURE__ */ __name((d) => d.message + (d.offer_id ? OFFER_NOTE : "") + FOOTER, "finalMessage");
async function listDrafts(env) {
  return json({ rows: (await env.DB.prepare("SELECT * FROM outreach_drafts ORDER BY id DESC LIMIT 50").all()).results.map((d) => ({ ...d, final_message: finalMessage(d) })) });
}
__name(listDrafts, "listDrafts");
async function approveDraft(env, b) {
  const d = await env.DB.prepare("SELECT * FROM outreach_drafts WHERE id = ?").bind(Number(b.id)).first();
  if (!d) return json({ error: "unknown draft" }, 404);
  if (d.status !== "draft") return json({ error: "already " + d.status }, 409);
  const a = await audience(env, d);
  if (!a.eligible.length) return json({ error: "Nobody is eligible for this draft right now, so there is nothing to approve." }, 409);
  await env.DB.prepare("UPDATE outreach_drafts SET status = 'approved', approved_at = ? WHERE id = ? AND status = 'draft'").bind(now2(), d.id).run();
  await audit(env, "draft-approve", { id: d.id, eligible: a.eligible.length });
  return json({ ok: true, eligible: a.eligible.length });
}
__name(approveDraft, "approveDraft");
async function handoffCsv(env, url) {
  const d = await env.DB.prepare("SELECT * FROM outreach_drafts WHERE id = ?").bind(Number(url.searchParams.get("id"))).first();
  if (!d) return json({ error: "unknown draft" }, 404);
  if (d.status === "draft") return json({ error: "Approve the draft first." }, 409);
  const a = await audience(env, d);
  await audit(env, "handoff-export", { id: d.id, rows: a.eligible.length });
  const msg = finalMessage(d);
  return new Response(
    csv(["phone", "first_name", "channel", "message"], a.eligible.map((p) => [p.phone, String(p.name || "").split(" ")[0], d.channel, msg])),
    { headers: { "Content-Type": "text/csv", "Cache-Control": "no-store" } }
  );
}
__name(handoffCsv, "handoffCsv");
async function markHandedOff(env, b) {
  const d = await env.DB.prepare("SELECT * FROM outreach_drafts WHERE id = ?").bind(Number(b.id)).first();
  if (!d) return json({ error: "unknown draft" }, 404);
  if (d.status !== "approved") return json({ error: d.status === "handed_off" ? "Already handed off." : "Approve the draft first." }, 409);
  const a = await audience(env, d);
  if (Number(b.expect) !== a.eligible.length) return json({ error: "The audience changed since you exported it. Export again.", now: a.eligible.length }, 409);
  const t = now2();
  await env.DB.batch([
    ...a.eligible.map((p) => env.DB.prepare("INSERT INTO contact_log (phone, draft_id, ts) VALUES (?,?,?)").bind(p.phone, d.id, t)),
    env.DB.prepare("UPDATE outreach_drafts SET status = 'handed_off', handed_off_at = ? WHERE id = ? AND status = 'approved'").bind(t, d.id)
  ]);
  await audit(env, "handed-off", { id: d.id, contacts: a.eligible.length });
  return json({ ok: true, contacts: a.eligible.length });
}
__name(markHandedOff, "markHandedOff");

// src/admin.js
var enc = new TextEncoder();
var J = /* @__PURE__ */ __name((o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }), "J");
var num2 = /* @__PURE__ */ __name((v, d) => v !== void 0 && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d, "num");
function config(env) {
  return {
    holdSeconds: Math.round(num2(env.HOLD_HOURS, 24) * 3600),
    budget: Math.round(num2(env.BUDGET_GHS, 11e3) * 100),
    part: Math.round(num2(env.PARTICIPATION_GHS, 10) * 100),
    ref: Math.round(num2(env.REFERRAL_GHS, 4) * 100),
    maxRef: num2(env.MAX_REFERRALS, 2),
    conversion: num2(env.CONVERSION, null)
  };
}
__name(config, "config");
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const A = new Uint8Array(x), B = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < A.length; i++) d |= A[i] ^ B[i];
  return d === 0;
}
__name(sameSecret, "sameSecret");
var csvCell2 = /* @__PURE__ */ __name((v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}, "csvCell");
var toCsv = /* @__PURE__ */ __name((head, rows) => [head.join(","), ...rows.map((r) => r.map(csvCell2).join(","))].join("\n") + "\n", "toCsv");
var ghs = /* @__PURE__ */ __name((p) => (p / 100).toFixed(2), "ghs");
var audit2 = /* @__PURE__ */ __name((env, action, detail) => env.DB.prepare("INSERT INTO audit (ts, action, detail) VALUES (?,?,?)").bind(Math.floor(Date.now() / 1e3), action, JSON.stringify(detail)).run(), "audit");
var PAYOUT_COLS = "(response_id, source_response_id, kind, amount_pesewas, phone, network, status, idempotency_key, eligible_at, created_at, updated_at)";
var COMMITTED = "(SELECT COALESCE(SUM(amount_pesewas),0) FROM payouts WHERE status != 'cancelled')";
async function approveOne(env, c, id, note, now3) {
  const r = await env.DB.prepare("SELECT r.id, r.status, r.ref_code, r.referred_by, c.reward_enabled FROM responses r JOIN campaigns c ON c.id = r.campaign_id WHERE r.id = ?").bind(id).first();
  if (!r) return { id, ok: false, reason: "not found" };
  if (!["pending", "review"].includes(r.status)) return { id, ok: false, reason: "already " + r.status };
  if (!r.reward_enabled) {
    const u = await env.DB.prepare("UPDATE responses SET status='approved', decided_at=?, decision_note=? WHERE id=? AND status IN ('pending','review')").bind(now3, note, id).run();
    return u.meta.changes ? { id, ok: true, reward: false } : { id, ok: false, reason: "already decided" };
  }
  const owed = r.ref_code ? (await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE referred_by = ? AND status = 'approved'").bind(r.ref_code).first()).n : 0;
  const worst = c.part + (r.referred_by ? c.ref : 0) + Math.min(c.maxRef, owed) * c.ref;
  const res = await env.DB.batch([
    env.DB.prepare(`UPDATE responses SET status='approved', decided_at=?, decision_note=? WHERE id=? AND status IN ('pending','review') AND ${COMMITTED} + ? <= ?`).bind(now3, note, id, worst, c.budget),
    // their own GH₵10
    env.DB.prepare(`INSERT OR IGNORE INTO payouts ${PAYOUT_COLS}
      SELECT id, id, 'participation', ?, phone, network, 'queued', 'part:' || id, ts + ?, ?, ? FROM responses WHERE id = ? AND status = 'approved'`).bind(c.part, c.holdSeconds, now3, now3, id),
    // GH₵4 to whoever gave them their referral code, once that person is approved too, up to the cap
    env.DB.prepare(`INSERT OR IGNORE INTO payouts ${PAYOUT_COLS}
      SELECT o.id, y.id, 'referral', ?, o.phone, o.network, 'queued', 'ref:' || y.id, y.ts + ?, ?, ?
      FROM responses y JOIN responses o ON o.ref_code = y.referred_by
      WHERE y.id = ? AND y.status = 'approved' AND o.status = 'approved' AND o.code != y.code
        AND (SELECT COUNT(*) FROM payouts p WHERE p.response_id = o.id AND p.kind = 'referral' AND p.status != 'cancelled') < ?`).bind(c.ref, c.holdSeconds, now3, now3, id, c.maxRef),
    // GH₵4 for people already approved who used THIS person's referral code (they were waiting for this approval)
    env.DB.prepare(`INSERT OR IGNORE INTO payouts ${PAYOUT_COLS}
      SELECT o.id, y.id, 'referral', ?, o.phone, o.network, 'queued', 'ref:' || y.id, y.ts + ?, ?, ?
      FROM responses y JOIN responses o ON o.ref_code = y.referred_by
      WHERE o.id = ? AND o.status = 'approved' AND y.status = 'approved' AND o.code != y.code
      ORDER BY y.id
      LIMIT max(0, ? - (SELECT COUNT(*) FROM payouts p WHERE p.response_id = ? AND p.kind = 'referral' AND p.status != 'cancelled'))`).bind(c.ref, c.holdSeconds, now3, now3, id, c.maxRef, id)
  ]);
  if (!res[0].meta.changes) return { id, ok: false, reason: "over budget (approving would pass the GH\u20B5" + ghs(c.budget) + " cap)" };
  return { id, ok: true };
}
__name(approveOne, "approveOne");
async function decide(env, c, body) {
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Number.isInteger).slice(0, 200);
  const note = String(body.note || "").slice(0, 200);
  const now3 = Math.floor(Date.now() / 1e3);
  if (!ids.length || !["approve", "decline"].includes(body.decision)) return J({ error: "send ids and decision (approve or decline)" }, 400);
  const results = [];
  for (const id of ids) {
    if (body.decision === "approve") results.push(await approveOne(env, c, id, note, now3));
    else {
      const r = await env.DB.prepare("UPDATE responses SET status='declined', excluded=CASE WHEN campaign_id != 'employee-pilot' THEN 1 ELSE 0 END, decided_at=?, decision_note=? WHERE id=? AND status IN ('pending','review')").bind(now3, note, id).run();
      results.push(r.meta.changes ? { id, ok: true } : { id, ok: false, reason: "not awaiting review" });
    }
  }
  await audit2(env, body.decision, { ids, note, ok: results.filter((r) => r.ok).length });
  return J({ results });
}
__name(decide, "decide");
async function approveClean(env, c, body) {
  const rows = (await env.DB.prepare("SELECT id FROM responses WHERE campaign_id = 'employee-pilot' AND status = 'pending' AND flags = '[]' ORDER BY id").all()).results;
  if (Number(body.expect) !== rows.length) return J({ error: "The number of clean responses changed. Reload and check again.", now: rows.length }, 409);
  const now3 = Math.floor(Date.now() / 1e3);
  const results = [];
  for (const { id } of rows) results.push(await approveOne(env, c, id, "approved with all clean", now3));
  await audit2(env, "approve-clean", { count: rows.length, ok: results.filter((r) => r.ok).length });
  return J({ results });
}
__name(approveClean, "approveClean");
async function queue(env, url) {
  const status = url.searchParams.get("status") || "review";
  const where = status === "awaiting" ? "r.status IN ('pending','review')" : "r.status = ?";
  const stmt = env.DB.prepare(`SELECT r.id, r.ts, r.status, r.flags, r.code, r.name, r.phone, r.network, r.answers, r.intent_score,
      r.seconds_total, r.referred_by, r.ref_code, r.decision_note, r.campaign_id, r.survey_version, r.incentivized, c.workplace
    FROM responses r LEFT JOIN codes c ON c.code = r.code WHERE ${where} ORDER BY r.id LIMIT 100`);
  const rows = (status === "awaiting" ? await stmt.all() : await stmt.bind(status).all()).results;
  return J({ rows: rows.map((r) => ({ ...r, flags: JSON.parse(r.flags || "[]"), answers: JSON.parse(r.answers || "{}") })) });
}
__name(queue, "queue");
async function summary(env, c) {
  const st = (await env.DB.prepare("SELECT status, COUNT(*) AS n FROM responses WHERE campaign_id = 'employee-pilot' GROUP BY status").all()).results;
  const clean = (await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE campaign_id='employee-pilot' AND status='pending' AND flags='[]'").first()).n;
  const pay = (await env.DB.prepare("SELECT status, COUNT(*) AS n, COALESCE(SUM(amount_pesewas),0) AS total FROM payouts GROUP BY status").all()).results;
  const committed = pay.filter((p) => p.status !== "cancelled").reduce((a, p) => a + p.total, 0);
  const seg = (await env.DB.prepare(`SELECT COALESCE(NULLIF(c.workplace,''),'(none)') AS workplace, COALESCE(json_extract(r.answers,'$.shift'),'?') AS shift,
      COUNT(*) AS n, ROUND(AVG(r.intent_score),1) AS avg_score
    FROM responses r LEFT JOIN codes c ON c.code = r.code WHERE r.status = 'approved' AND r.campaign_id = 'employee-pilot' AND r.survey_version = 'v1' GROUP BY 1, 2 ORDER BY n DESC`).all()).results.map((s) => ({ ...s, expected_weekly_orders: c.conversion === null ? null : Math.round(s.n * (s.avg_score / 100) * c.conversion * 10) / 10 }));
  const byCampaign = (await env.DB.prepare("SELECT campaign_id, survey_version, status, COUNT(*) AS n FROM responses GROUP BY 1,2,3 ORDER BY 1,2,3").all()).results;
  return J({
    by_campaign: byCampaign,
    responses: Object.fromEntries(st.map((s) => [s.status, s.n])),
    clean_pending: clean,
    payouts: pay,
    budget_pesewas: c.budget,
    committed_pesewas: committed,
    conversion: c.conversion,
    hold_hours: c.holdSeconds / 3600,
    segments: seg
  });
}
__name(summary, "summary");
async function payouts(env, url) {
  const status = url.searchParams.get("status") || "queued";
  const now3 = Math.floor(Date.now() / 1e3);
  const rows = (await env.DB.prepare(`SELECT p.id, p.kind, p.amount_pesewas, p.phone, p.network, p.status, p.eligible_at, p.batch_id, p.provider_ref, r.name
    FROM payouts p JOIN responses r ON r.id = p.response_id WHERE p.status = ? ORDER BY p.id LIMIT 300`).bind(status).all()).results;
  return J({ rows: rows.map((p) => ({ ...p, due: p.eligible_at <= now3 })), now: now3 });
}
__name(payouts, "payouts");
async function batchRows(env, batch) {
  return (await env.DB.prepare(`SELECT phone, network, SUM(amount_pesewas) AS total, COUNT(*) AS n, group_concat(id, ';') AS ids
    FROM payouts WHERE batch_id = ? GROUP BY phone, network ORDER BY phone`).bind(batch).all()).results;
}
__name(batchRows, "batchRows");
var batchCsv = /* @__PURE__ */ __name((rows) => toCsv(["phone", "network", "amount_ghs", "payout_ids"], rows.map((r) => [r.phone, r.network, ghs(r.total), r.ids])), "batchCsv");
async function exportDue(env) {
  const now3 = Math.floor(Date.now() / 1e3);
  const batch = "B" + now3.toString(36).toUpperCase() + crypto.getRandomValues(new Uint8Array(2)).reduce((a, b) => a + b.toString(16).padStart(2, "0"), "").toUpperCase();
  const r = await env.DB.prepare("UPDATE payouts SET status='exported', batch_id=?, updated_at=? WHERE status='queued' AND eligible_at <= ?").bind(batch, now3, now3).run();
  if (!r.meta.changes) return J({ batch: null, count: 0, message: "Nothing is due yet. Payouts wait for the review hold to end." });
  const rows = await batchRows(env, batch);
  await audit2(env, "export", { batch, payouts: r.meta.changes, phones: rows.length });
  return J({ batch, count: r.meta.changes, phones: rows.length, total_pesewas: rows.reduce((a, x) => a + x.total, 0), csv: batchCsv(rows) });
}
__name(exportDue, "exportDue");
async function mark(env, body) {
  const batch = String(body.batch_id || "");
  const failed = (Array.isArray(body.failed_phones) ? body.failed_phones : []).map((p) => String(p).replace(/\s/g, "")).filter((p) => /^0\d{9}$/.test(p));
  const ref = String(body.provider_ref || "").slice(0, 80);
  const now3 = Math.floor(Date.now() / 1e3);
  const marks = failed.map(() => "?").join(",");
  const stmts = [];
  if (failed.length) stmts.push(env.DB.prepare(`UPDATE payouts SET status='failed', updated_at=? WHERE batch_id=? AND status='exported' AND phone IN (${marks})`).bind(now3, batch, ...failed));
  stmts.push(env.DB.prepare(`UPDATE payouts SET status='sent', sent_at=?, updated_at=?, provider_ref=? WHERE batch_id=? AND status='exported'`).bind(now3, now3, ref, batch));
  const res = await env.DB.batch(stmts);
  const sent = res[res.length - 1].meta.changes;
  if (!sent && !(failed.length && res[0].meta.changes)) return J({ error: "That batch has nothing waiting to be marked." }, 409);
  await audit2(env, "mark", { batch, sent, failed: failed.length ? res[0].meta.changes : 0 });
  return J({ sent, failed: failed.length ? res[0].meta.changes : 0 });
}
__name(mark, "mark");
async function setStatus(env, body, from, to, action) {
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Number.isInteger).slice(0, 300);
  if (!ids.length) return J({ error: "send ids" }, 400);
  const now3 = Math.floor(Date.now() / 1e3);
  const r = await env.DB.prepare(`UPDATE payouts SET status=?, batch_id=NULL, updated_at=? WHERE status=? AND id IN (${ids.map(() => "?").join(",")})`).bind(to, now3, from, ...ids).run();
  await audit2(env, action, { ids, changed: r.meta.changes });
  return J({ changed: r.meta.changes });
}
__name(setStatus, "setStatus");
async function resultsCsv(env) {
  const rows = (await env.DB.prepare(`SELECT r.id, r.campaign_id, r.survey_version, r.respondent_type, r.incentivized, r.excluded, COALESCE(c.workplace,'') AS workplace, r.intent_score, r.seconds_total, r.status, r.answers
    FROM responses r LEFT JOIN codes c ON c.code = r.code WHERE r.status IN ('approved','pending','review') ORDER BY r.id`).all()).results;
  const keys = [
    "shift",
    "days",
    "meals",
    "spend",
    "plan",
    "ceiling",
    "freq",
    "matters",
    "pickup",
    "startday",
    "buy_items",
    "spend_band",
    "hh_size",
    "difficulty",
    "motive",
    "barrier",
    "consolidate",
    "window",
    "method",
    "payment",
    "fulfil",
    "pickup_point",
    "fulfil_window",
    "fee_ok",
    "location"
  ];
  return toCsv(["id", "campaign", "survey_version", "respondent_type", "incentivized", "excluded", "status", "workplace", "intent_score(v1 only)", ...keys, "buying_pattern"], rows.map((r) => {
    const a = JSON.parse(r.answers || "{}");
    return [r.id, r.campaign_id, r.survey_version, r.respondent_type || "", r.incentivized, r.excluded, r.status, r.workplace, r.intent_score, ...keys.map((k) => a[k] ?? ""), String(a.buy_items || "").split(",").filter((k) => a["bf_" + k]).map((k) => k + ": " + String(a["bw_" + k]).split(",").join("+") + " / " + a["bf_" + k]).join("; ")];
  }));
}
__name(resultsCsv, "resultsCsv");
async function handleAdmin(request, env, url) {
  if (!env.ADMIN_TOKEN) return J({ error: "admin is not set up" }, 503);
  const given = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!given || !await sameSecret(given, env.ADMIN_TOKEN)) return J({ error: "unauthorized" }, 401);
  const c = config(env);
  const p = url.pathname.replace("/api/admin", "");
  const post = request.method === "POST";
  const body = post ? await request.json().catch(() => ({})) : {};
  if (p === "/summary") return summary(env, c);
  if (p === "/queue") return queue(env, url);
  if (p === "/payouts") return payouts(env, url);
  if (p === "/results.csv") return new Response(await resultsCsv(env), { headers: { "Content-Type": "text/csv", "Cache-Control": "no-store" } });
  if (p === "/batch.csv") return new Response(batchCsv(await batchRows(env, url.searchParams.get("id") || "")), { headers: { "Content-Type": "text/csv", "Cache-Control": "no-store" } });
  if (p === "/batches") return J({ rows: (await env.DB.prepare("SELECT batch_id, status, COUNT(*) AS n, SUM(amount_pesewas) AS total FROM payouts WHERE batch_id IS NOT NULL GROUP BY batch_id, status ORDER BY batch_id DESC LIMIT 30").all()).results });
  if (p === "/products") return listProducts(env);
  if (p === "/campaigns") return listCampaigns(env);
  if (p === "/demand") return demand(env, url);
  if (p === "/offers") return listOffers(env);
  if (p === "/demand.csv") return demandCsv(env, url);
  if (p === "/other-answers") return otherAnswers(env, url);
  if (p === "/outreach/drafts") return listDrafts(env);
  if (p === "/outreach/handoff.csv") return handoffCsv(env, url);
  if (!post) return J({ error: "not found" }, 404);
  if (p === "/products/save") return saveProduct(env, body);
  if (p === "/campaigns/update") return updateCampaign(env, body);
  if (p === "/offers/create") return createOffer(env, body);
  if (p === "/reconfirm") return reconfirm(env, body);
  if (p === "/offers/survey") return offerSurvey(env, body);
  if (p === "/scenario/save") return saveScenario(env, body);
  if (p === "/orders/import") return importOrders(env, body);
  if (p === "/suppress") return suppress(env, body);
  if (p === "/outreach/preview") return outreachPreview(env, body);
  if (p === "/outreach/drafts/create") return createDraft(env, body);
  if (p === "/outreach/drafts/approve") return approveDraft(env, body);
  if (p === "/outreach/drafts/handed-off") return markHandedOff(env, body);
  if (p === "/decide") return decide(env, c, body);
  if (p === "/approve-clean") return approveClean(env, c, body);
  if (p === "/payouts/export") return exportDue(env);
  if (p === "/payouts/mark") return mark(env, body);
  if (p === "/payouts/requeue") return setStatus(env, body, "failed", "queued", "requeue");
  if (p === "/payouts/cancel") return setStatus(env, body, "queued", "cancelled", "cancel");
  return J({ error: "not found" }, 404);
}
__name(handleAdmin, "handleAdmin");

// src/worker.js
var OPTOUT_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Stop messages</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1d2a24}input,button{font:inherit;width:100%;min-height:52px;border-radius:12px;border:2px solid #d9e2dc;padding:0 14px;margin:8px 0}button{background:#1f6f4a;color:#fff;border:0;font-weight:700}</style></head>
<body><h1>Stop messages from Workers Food Club</h1><p>Enter the phone number you gave us. We will stop contacting it and will not use it for offers again.</p>
<input id="p" type="tel" inputmode="tel" placeholder="024 123 4567" autocomplete="tel"><button id="b">Stop messages</button><p id="m" role="status"></p>
<script>document.getElementById("b").onclick=async()=>{const m=document.getElementById("m");const r=await fetch("/api/optout",{method:"POST",body:JSON.stringify({phone:document.getElementById("p").value})});const j=await r.json();m.textContent=j.message||"Something went wrong."};<\/script></body></html>`;
async function optOut(env, body) {
  const phone = normPhone(body.phone);
  if (!phone) return json({ message: "Please enter a Ghana phone number like 024 123 4567." }, 400);
  const t = Math.floor(Date.now() / 1e3);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO suppression (phone, reason, source, ts) VALUES (?,?,?,?)").bind(phone, "withdrawn by the person", "optout_page", t),
    // withdraw the choices on every response with this phone; the latest row per purpose is what counts
    env.DB.prepare(`INSERT INTO consents (response_id, purpose, granted, wording_version, wording_text, channels, source, ts)
      SELECT r.id, p.purpose, 0, ?, 'Withdrawn at the opt-out page', '[]', 'optout_page', ? FROM responses r, (SELECT 'followup' AS purpose UNION SELECT 'marketing') p WHERE r.phone = ?`).bind(CONSENT_VERSION, t, phone),
    env.DB.prepare("INSERT INTO audit (ts, action, detail) VALUES (?,?,?)").bind(t, "optout", JSON.stringify({ phone_last4: phone.slice(-4) }))
  ]);
  return json({ message: "Done. We will not contact this number again." });
}
__name(optOut, "optOut");
var MIN_SECONDS = 60;
var MAX_REFERRALS = 2;
function intentScore(a) {
  let s = 0;
  s += { A: 40, B: 40, C: 15 }[a.plan] || 0;
  s += { "0": 0, "1-2": 8, "3-4": 17, "5+": 25 }[a.freq] || 0;
  if (a.pickup && ["thisweek", "nextweek"].includes(a.startday)) s += 25;
  else if (a.pickup && a.startday === "later") s += 10;
  s += ["21-30", "o30"].includes(a.ceiling) ? 10 : a.ceiling === "15-20" ? 5 : 0;
  return s;
}
__name(intentScore, "intentScore");
function consistencyFlag(a) {
  const wants = { "0": 0, "1-2": 1, "3-4": 2, "5+": 3 }[a.freq] ?? 0;
  if (["A", "B"].includes(a.plan) && wants === 0) return "chose a plan but wants 0 meals a week";
  if (a.plan === "D" && wants >= 2) return "chose no plan but wants 3+ meals a week";
  return "";
}
__name(consistencyFlag, "consistencyFlag");
var reply = /* @__PURE__ */ __name((obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }), "reply");
async function decide2(env, body) {
  const a = body.answers || {};
  const code = String(a.code || "").trim().toUpperCase();
  const flags = [];
  if (a._hp) return ["rejected", "Your answers could not be accepted.", ["honeypot"]];
  if (a.adult !== "yes") return ["rejected", "This survey is only for employees aged 18 and over.", ["under18"]];
  if (!/^[A-Z0-9-]{4,16}$/.test(code)) return ["rejected", "We could not find that invite code. Check the slip you were given.", ["bad_code"]];
  const row = await env.DB.prepare("SELECT code FROM codes WHERE code = ?").bind(code).first();
  if (!row) return ["rejected", "We could not find that invite code. Check the slip you were given.", ["bad_code"]];
  if (!/^0[2-5]\d{8}$/.test(String(a.phone_norm || ""))) return ["rejected", "That phone number does not look right.", ["bad_phone"]];
  const usedCode = await env.DB.prepare("SELECT 1 FROM responses WHERE code = ? AND status != 'rejected'").bind(code).first();
  if (usedCode) return ["rejected", "That invite code has already been used.", ["code_reused"]];
  const usedPhone = await env.DB.prepare("SELECT 1 FROM responses WHERE phone = ? AND status != 'rejected'").bind(a.phone_norm).first();
  if (usedPhone) return ["rejected", "That phone number has already received a reward in this survey.", ["phone_reused"]];
  if ((body.seconds_total || 0) < MIN_SECONDS) flags.push("too_fast");
  const cf = consistencyFlag(a);
  if (cf) flags.push("inconsistent: " + cf);
  const refIn = String(a.ref_in || "").trim().toUpperCase();
  if (refIn) {
    const owner = await env.DB.prepare("SELECT code FROM responses WHERE ref_code = ?").bind(refIn).first();
    if (!owner) flags.push("unknown_referral_code");
    else if (owner.code === code) flags.push("self_referral");
    else {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM responses WHERE referred_by = ?").bind(refIn).first();
      if (n.n >= MAX_REFERRALS) flags.push("referral_cap_reached");
    }
  }
  return [flags.length ? "review" : "pending", "", flags];
}
__name(decide2, "decide");
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, env, url);
    if (url.pathname === "/api/config") return publicConfig(env, url);
    if (url.pathname === "/optout") return new Response(OPTOUT_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" } });
    if (url.pathname === "/api/optout") {
      if (request.method !== "POST") return reply({ error: "method" }, 405);
      const t = await request.text();
      if (t.length > 500) return reply({ error: "too large" }, 413);
      return optOut(env, (() => {
        try {
          return JSON.parse(t);
        } catch {
          return {};
        }
      })());
    }
    if (url.pathname === "/admin") {
      return new Response(adminHtml, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
    }
    if (url.pathname !== "/api/submit") {
      if (url.pathname !== "/" && url.pathname !== "/index.html") return new Response("Not found", { status: 404 });
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
    }
    if (request.method !== "POST") return reply({ error: "method" }, 405);
    const text = await request.text();
    if (text.length > 2e4) return reply({ error: "too large" }, 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return reply({ error: "bad json" }, 400);
    }
    const campaign = await getCampaign(env, String(body.campaign_id || "employee-pilot"));
    if (!campaign) return reply({ status: "rejected", reason: "This survey link is not valid." });
    if (body.survey_version === void 0 && campaign.survey_version !== "v1") return reply({ status: "rejected", reason: "This survey was updated. Please reload the page and start again." });
    if (campaign.audience === "prospect" || body.survey_version !== void 0) return submitGrocery(env, body, campaign);
    if (campaign.status !== "live") return reply({ status: "rejected", reason: "This survey is not open." });
    const [status, reason, flags] = await decide2(env, body);
    const a = body.answers || {};
    const code = String(a.code || "").trim().toUpperCase().slice(0, 16);
    const refCode = status === "rejected" ? null : "R-" + [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const { name, phone, phone_norm, _hp, ...rest } = a;
    try {
      await env.DB.prepare(
        "INSERT INTO responses (ts,status,flags,code,phone,name,network,answers,intent_score,seconds_total,ms_per_screen,referred_by,ref_code,campaign_id,survey_version,incentivized,consent_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)"
      ).bind(
        Math.floor(Date.now() / 1e3),
        status,
        JSON.stringify(flags),
        code,
        String(phone_norm || "").slice(0, 10),
        String(name || "").slice(0, 60),
        String(a.network || "").slice(0, 10),
        JSON.stringify(rest).slice(0, 4e3),
        status === "rejected" ? null : intentScore(a),
        Math.round(Number(body.seconds_total) || 0),
        JSON.stringify(body.ms_per_screen || {}).slice(0, 500),
        String(a.ref_in || "").trim().toUpperCase().slice(0, 16) || null,
        refCode,
        campaign.id,
        "v1",
        null
      ).run();
    } catch (e) {
      return reply({ status: "rejected", reason: "That invite code or phone number has already been used." });
    }
    const out = { status, reason };
    if (refCode) out.ref_code = refCode;
    return reply(out);
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map

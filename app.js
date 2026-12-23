import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import * as L from "./lib.js?v=7";

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString("en-IN");
const pos = (p) => (p == null ? "–" : p.toFixed(1));

// Element builder. Text always goes in as text, never as HTML.
function h(tag, props = {}, ...kids) {
  const e = tag === "svg" || h.svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "value") e.value = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
const s = (tag, props, ...kids) => { h.svg = true; try { return h(tag, props, ...kids); } finally { h.svg = false; } };

let store, sites = [], toastTimer;
const toast = (m) => { $("toast").textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").textContent = ""), 5000); };
const guard = (fn) => async (ev) => {
  ev?.preventDefault?.();
  const b = ev?.submitter || (ev?.currentTarget?.tagName === "BUTTON" ? ev.currentTarget : null);
  if (b) b.disabled = true;
  try { await fn(ev); } catch (e) { toast(e.message); } finally { if (b) b.disabled = false; }
};
const btn = (text, fn, cls = "") => h("button", { type: "button", class: "btn " + cls, onclick: guard(fn) }, text);
const select = (opts, value, onchange, label) => h("select", { "aria-label": label, onchange: (e) => onchange(e.target.value) },
  opts.map(([v, t]) => h("option", { value: v, selected: v === value }, t)));
const field = (label, input) => h("label", {}, label, input);
const ICONS = { up: "M4 17l6-6 4 4 6-8M14 7h6v6", down: "M4 7l6 6 4-4 6 8M14 17h6v-6", search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20", click: "M6 4l12 7-5 1.5L10.500 18z",
  call: "M6 4h3l1.500 4-2 1.500a11 11 0 0 0 5 5l1.500-2 4 1.500v3a2 2 0 0 1-2 2A15 15 0 0 1 4 6a2 2 0 0 1 2-2z" };
const icon = (k) => s("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" }, s("path", { d: ICONS[k], fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
const stat = (label, value, sub, tone = "", ic) => h("div", { class: "stat " + tone }, h("span", { class: "lab" }, ic && icon(ic), label), h("b", {}, value), h("span", {}, sub || ""));
const table = (cols, rows) => h("div", { class: "scroll" }, h("table", {},
  h("thead", {}, h("tr", {}, cols.map((c) => h("th", { class: c.n ? "n" : null, scope: "col" }, c.t)))),
  h("tbody", {}, rows.map((r) => h("tr", {}, r.map((v, i) => h("td", { class: cols[i].n ? "n" : null }, v ?? "–")))))));
const shortTable = (cols, rows, max = 10) => {
  const box = h("div"), draw = (all) => box.replaceChildren(table(cols, all ? rows : rows.slice(0, max)),
    ...(rows.length > max ? [h("p", { class: "more noprint" }, btn(all ? "Show fewer" : `Show all ${fmt(rows.length)}`, () => { draw(!all); if (all) box.closest(".card").scrollIntoView({ block: "start" }); }))] : []));
  draw(false); return box;
};
const callDelta = (now, prev) => {
  const d = now - prev;
  return d ? h("span", { class: d > 0 ? "up" : "down" }, `${d > 0 ? "▲" : "▼"} ${fmt(Math.abs(d))}`) : "0";
};
const STATUS = { up: "▲ Up", down: "▼ Down", steady: "Steady", new: "New", lost: "Lost", none: "Not found" };
const statusPill = (st) => h("span", { class: "pill st-" + st }, STATUS[st]);
// How many keywords sit on each Google page. Widths are shares of all tracked keywords.
const shareBar = (parts) => h("div", { class: "bar", role: "img", "aria-label": parts.map((p) => `${p.name}: ${p.n}`).join(", ") },
  parts.filter((p) => p.n > 0).map((p) => { const tip = (e) => showTip(e, `${fmt(p.n)} keywords`, p.name);
    return h("i", { class: "g" + p.k, style: `flex:${p.n} 0 0`, onpointermove: tip, onpointerleave: hideTip }); }));
const total = (a, k) => a.reduce((t, x) => t + Number(x[k]), 0);

function dialog(title, ...kids) {
  $("dlg").replaceChildren(h("div", { class: "head" }, h("h2", {}, title), btn("Close", () => $("dlg").close())), ...kids);
  $("dlg").showModal();
}
function download(name, rows) {
  const a = h("a", { href: URL.createObjectURL(new Blob([L.toCsv(rows)], { type: "text/csv" })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---- charts ----
function showTip(ev, value, label) {
  const t = $("tip"), r = ev.currentTarget.getBoundingClientRect();
  (document.querySelector("dialog[open]") || document.body).append(t);
  t.replaceChildren(h("b", {}, value), label); t.hidden = false;
  const x = ev.clientX || r.x, y = ev.clientY || r.y;
  t.style.left = Math.max(4, Math.min(x + 12, innerWidth - t.offsetWidth - 8)) + "px"; t.style.top = Math.max(4, y - 50) + "px";
}
const hideTip = () => ($("tip").hidden = true);
function niceMax(v) { const p = 10 ** Math.floor(Math.log10(Math.max(v, 1))); return Math.max(4, [1, 2, 4, 8, 10].find((m) => m * p >= v) * p); }

function callsChart(rows, from, to, width) {
  const m = new Map(rows.map((r) => [r.date, Number(r.calls)]));
  let days = L.daysBetween(from, to) + 1, step = days > 60 ? 7 : 1, bins = [];
  for (let i = 0; i < days; i += step) {
    const a = L.addDays(from, i), b = L.addDays(from, Math.min(i + step, days) - 1); let v = 0;
    for (let d = a; d <= b; d = L.addDays(d, 1)) v += m.get(d) || 0;
    bins.push({ v, label: a === b ? L.fmtDate(a) : `${L.fmtDate(a)} – ${L.fmtDate(b)}`, tick: L.fmtDate(a) });
  }
  const H = 220, l = 40, b = 24, t = 10, max = niceMax(Math.max(...bins.map((x) => x.v))), w = (width - l) / bins.length;
  const y = (v) => t + (H - t - b) * (1 - v / max), bw = Math.min(24, w - 2), every = Math.ceil(bins.length / Math.max(2, Math.floor(width / 80)));
  return s("svg", { viewBox: `0 0 ${width} ${H}`, role: "img", "aria-label": `Calls ${step === 7 ? "per week" : "per day"}` },
    [0, max / 2, max].map((v) => [s("line", { x1: l, x2: width, y1: y(v), y2: y(v), stroke: v ? "var(--grid)" : "var(--axis)" }), s("text", { x: l - 8, y: y(v) + 4, "text-anchor": "end" }, fmt(v))]).flat(),
    bins.map((x, i) => {
      const cx = l + w * (i + 0.5), h0 = y(0) - y(x.v), r = Math.min(4, bw / 2, h0), x0 = cx - bw / 2;
      const tip = (e) => showTip(e, `${fmt(x.v)} calls`, x.label);
      return s("g", { tabindex: 0, "aria-label": `${x.label}: ${x.v} calls`, onpointermove: tip, onfocus: tip, onpointerleave: hideTip, onblur: hideTip },
        s("rect", { x: l + w * i, y: t, width: w, height: H - t - b, fill: "transparent" }),
        x.v > 0 && s("path", { fill: "var(--series)", d: `M${x0} ${y(0)}v${-(h0 - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h0 - r}z` }),
        i % every === 0 && s("text", { x: cx, y: H - 6, "text-anchor": i ? "middle" : "start" }, x.tick));
    }));
}

function rankChart(rows, width) {
  const H = 260, l = 34, r = 44, b = 24, t = 12, from = rows[0].date, span = Math.max(1, L.daysBetween(from, rows.at(-1).date));
  const max = Math.max(10, Math.ceil(Math.max(...rows.map((x) => x.position)) / 10) * 10);
  const X = (d) => l + (width - l - r) * L.daysBetween(from, d) / span, Y = (p) => t + (H - t - b) * (p - 1) / (max - 1);
  let d = "", prev; // the line breaks where Google showed nothing for over 3 days
  for (const x of rows) { d += `${prev && L.daysBetween(prev, x.date) <= 3 ? "L" : "M"}${X(x.date).toFixed(1)} ${Y(x.position).toFixed(1)}`; prev = x.date; }
  const last = rows.at(-1), hair = s("line", { y1: t, y2: H - b, stroke: "var(--axis)", visibility: "hidden" });
  const dot = s("circle", { r: 4, fill: "var(--series)", stroke: "var(--surface)", "stroke-width": 2, cx: X(last.date), cy: Y(last.position) });
  const svg = s("svg", { viewBox: `0 0 ${width} ${H}`, role: "img", "aria-label": `Position from ${from} to ${last.date}, latest ${pos(last.position)}` },
    [1, max / 2, max].map((v) => [s("line", { x1: l, x2: width - r, y1: Y(v), y2: Y(v), stroke: "var(--grid)" }), s("text", { x: l - 8, y: Y(v) + 4, "text-anchor": "end" }, v)]).flat(),
    s("text", { x: l, y: H - 6 }, L.fmtDate(from)), s("text", { x: width - r, y: H - 6, "text-anchor": "end" }, L.fmtDate(last.date)),
    hair, s("path", { d, fill: "none", stroke: "var(--series)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }), dot,
    s("text", { x: X(last.date) + 9, y: Y(last.position) + 4, style: "fill:var(--ink);font-weight:600" }, pos(last.position)));
  svg.addEventListener("pointermove", (e) => {
    const box = svg.getBoundingClientRect(), x = (e.clientX - box.x) * width / box.width;
    const n = rows.reduce((a, c) => (Math.abs(X(c.date) - x) < Math.abs(X(a.date) - x) ? c : a));
    for (const a of ["x1", "x2"]) hair.setAttribute(a, X(n.date));
    hair.setAttribute("visibility", "visible"); dot.setAttribute("cx", X(n.date)); dot.setAttribute("cy", Y(n.position));
    showTip(e, `Position ${pos(n.position)}`, `${L.fmtDate(n.date)} · ${fmt(n.clicks)} clicks · ${fmt(n.impressions)} impressions`);
  });
  svg.addEventListener("pointerleave", () => { hideTip(); hair.setAttribute("visibility", "hidden"); dot.setAttribute("cx", X(last.date)); dot.setAttribute("cy", Y(last.position)); });
  return svg;
}
const chartWidth = () => Math.max(300, Math.min(1192, innerWidth - 48) - 42);

// ---- Google ----
const here = () => location.origin + location.pathname;
async function connectGoogle() { location.href = (await store.google({ action: "connect", redirect: here() })).url; }
function googleProblem(e) {
  if (e.code !== "connect" && e.code !== "setup") throw e;
  dialog("Connect Google", h("p", {}, e.code === "setup" ? "The Google side is not finished yet, so syncing cannot start. " + e.message
    : "Allow the dashboard to read your Search Console once. After that every site in it, and any site you add later, comes here when you sync."),
    e.code === "connect" ? h("p", {}, btn("Connect Google", connectGoogle, "main")) : "");
}
// Brings in new sites from Search Console, then refreshes every site.
async function syncAll() {
  try {
    toast("Looking for new sites…");
    const { added } = await store.google({ action: "discover" });
    sites = await store.sites();
    let done = 0; const failed = [], queue = [...sites.filter((x) => x.gsc_property)], all = queue.length;
    const work = async () => { for (let x; (x = queue.shift());) { try { await store.google({ site_id: x.id, days: 14 }); } catch { failed.push(x.name); } toast(`Syncing ${++done} of ${all}…`); } };
    await Promise.all([work(), work(), work()]);
    await reload();
    toast([`${all - failed.length} sites synced`, added.length && `new: ${added.join(", ")}`, failed.length && `failed: ${failed.join(", ")}`].filter(Boolean).join(" · "));
  } catch (e) { googleProblem(e); }
}

// ---- pages ----
const PERIODS = [["week", "This week"], ["lastweek", "Last week"], ["month", "This month"], ["lastmonth", "Last month"], ["90", "Last 90 days"]];
// Google shows about ten results a page, so position 11.4 is page 2.
const gPage = (p) => p == null ? 0 : Math.ceil(p / 10);
const PAGES = [["1", "Page 1"], ["2", "Page 2"], ["3", "Page 3"], ["4", "Page 4 or lower"], ["0", "Not found"]];
const pageKey = (k) => String(Math.min(gPage(k.position_now), 4));
const RANGES = ["7", "20", "30", "90"].map((n) => [n, `Last ${n} days`]);
const state = { site: (() => { try { return localStorage.getItem("site"); } catch { return null; } })(), range: "30", period: "month", filter: "all", gpage: null, search: "", callSite: "" };
const set = (k) => (v) => { state[k] = v; render(); };
const siteName = (id) => sites.find((x) => x.id === id)?.name ?? "–";

// The chosen site stays chosen on every page and after a refresh.
const current = () => sites.find((x) => x.id === state.site) || sites[0];
function choose(id) { state.site = id; try { localStorage.setItem("site", id); } catch { /* private window */ } }
const picker = (go) => h("label", { class: "pick" }, h("span", {}, "Website"), select(sites.map((x) => [x.id, x.name]), current().id, go, "Website"));
const noSites = () => [h("div", { class: "empty" }, h("p", {}, "No sites yet. Sync with Search Console or add your first site."), h("div", { class: "row", style: "justify-content:center" }, btn("Sync all sites", syncAll, "main"), btn("Add site", () => siteForm())))];
const menu = (label, ...items) => h("details", { class: "menu", onclick: (e) => { if (e.target.tagName === "BUTTON") e.currentTarget.open = false; } }, h("summary", { class: "btn" }, label), h("div", {}, items));

async function sitePage() {
  if (!sites.length) return noSites();
  const site = current(), id = site.id, p = L.callPeriod(state.period, L.today()), before = `vs previous ${state.range} days`;
  const [ks, daily, bySite, vols] = await Promise.all([store.keywordReport(id, +state.range), store.callsDaily(p.from, p.to, id), store.callsBySite(p), store.volumes(id)]);
  const V = new Map(vols.map((v) => [v.id, v]));
  const calls = bySite.find((x) => x.site_id === id), count = (f) => fmt(ks.filter(f).length);
  if (state.gpage === null) state.gpage = ks.some((k) => pageKey(k) === "1") ? "1" : "all";
  const body = h("div"), pages = h("div", { class: "pages" });
  const draw = () => {
    const parts = PAGES.map(([k, name]) => ({ k, name, n: ks.filter((x) => pageKey(x) === k).length }));
    pages.replaceChildren(shareBar(parts), h("div", { class: "row noprint" }, [{ k: "all", name: "All", n: ks.length }, ...parts].map((p) =>
      h("button", { type: "button", class: "chip", "aria-pressed": String(state.gpage === p.k), onclick: () => { state.gpage = p.k; draw(); pages.querySelector("[aria-pressed=true]").focus({ preventScroll: true }); } },
        p.k !== "all" && h("i", { class: "g" + p.k }), p.name, h("b", {}, fmt(p.n))))));
    const list = ks.filter((k) => (state.filter === "all" || k.status === state.filter) && (state.gpage === "all" || pageKey(k) === state.gpage) && k.keyword.includes(state.search.toLowerCase()));
    body.replaceChildren(list.length ? shortTable(
      [{ t: "Keyword" }, { t: "Google page" }, { t: "Position", n: 1 }, { t: "Before", n: 1 }, { t: "Change", n: 1 }, { t: "Status" }, { t: "Clicks", n: 1 }, { t: "Impressions", n: 1 }, ...(V.size ? [{ t: "Searches a month", n: 1 }] : [])],
      list.map((k) => { const d = k.position_now != null && k.position_prev != null ? Math.round((k.position_prev - k.position_now) * 10) / 10 + 0 : null; const c = k.status === "up" ? "up" : k.status === "down" || k.status === "lost" ? "down" : null;
        return [h("button", { class: "link", type: "button", onclick: guard(() => keywordDialog(k, site)) }, k.keyword), k.position_now == null ? "–" : h("span", { class: "pill p" + pageKey(k) }, "Page " + gPage(k.position_now)), h("b", {}, pos(k.position_now)), pos(k.position_prev),
          d == null ? "–" : h("span", { class: c }, (d > 0 ? "+" : "") + d.toFixed(1)), statusPill(k.status), fmt(k.clicks), fmt(k.impressions), ...(V.size ? [V.has(k.id) ? fmt(V.get(k.id).volume) : "–"] : [])]; }))
      : h("p", { class: "empty" }, ks.length ? "No keyword matches this filter." : "No keywords yet. Use “Add keywords” above."));
  };
  draw();
  const label = RANGES.find((r) => r[0] === state.range)[1], pl = PERIODS.find((r) => r[0] === state.period)[1];
  return [
    h("h1", { class: "only-print" }, site.name),
    h("div", { class: "head" }, h("div", { class: "row noprint" }, picker((v) => { location.hash = "#/site/" + v; }), h("label", { class: "pick" }, h("span", {}, "Period"), select(RANGES, state.range, set("range"), "Period"))),
      h("div", { class: "row noprint" },
        btn("Sync now", async () => { toast("Syncing…"); try { const { rows } = await store.google({ site_id: id, days: 14 }); await reload(); toast(`Synced: ${fmt(rows)} daily positions`); } catch (e) { if (!store.demo && !e.code) await reload(); googleProblem(e); } }, "main"),
        btn("Sync all sites", syncAll), menu("More", btn("Add keywords", () => keywordForm(site)), btn("Edit this site", () => siteForm(site)), btn("Add site", () => siteForm()),
        btn("Export CSV", () => download(`${site.domain}-rankings.csv`, [["Keyword", "Google page", "Position", "Before", "Status", "Clicks", "Impressions", "Searches a month"],
          ...ks.map((k) => [k.keyword, gPage(k.position_now) || "Not found", k.position_now?.toFixed(1), k.position_prev?.toFixed(1), STATUS[k.status].replace(/^\W+/, ""), Number(k.clicks), Number(k.impressions), V.get(k.id)?.volume])])),
        btn("Print / PDF", () => print())))),
    h("p", { class: "muted under" }, `${site.domain} · Google data to ${L.fmtDate(ks[0]?.data_to)}`),
    site.last_sync_error && h("p", { class: "card down" }, "Last sync failed: " + site.last_sync_error),
    h("div", { class: "stats" }, stat("Moved up", count((k) => k.status === "up"), before, "good", "up"), stat("Moved down", count((k) => k.status === "down"), before, "bad", "down"),
      stat("On Google page 1", count((k) => gPage(k.position_now) === 1), `of ${fmt(ks.length)} keywords`, "blue", "search"), stat("Clicks", fmt(total(ks, "clicks")), label, "blue", "click"),
      stat(`Calls, ${pl.toLowerCase()}`, fmt(calls.calls), `${fmt(calls.prev_calls)} ${p.vs}`, "call", "call")),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, `Keyword rankings, ${label.toLowerCase()}`), h("div", { class: "row noprint" },
      select([["all", "All statuses"], ...Object.entries(STATUS)], state.filter, (v) => { state.filter = v; draw(); }, "Status"),
      h("input", { type: "search", placeholder: "Find keyword", "aria-label": "Find keyword", value: state.search, oninput: (e) => { state.search = e.target.value; draw(); } }))), pages, body),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, `Calls, ${pl.toLowerCase()}`), h("div", { class: "row noprint" }, select(PERIODS, state.period, set("period"), "Call period"), btn("Add calls", () => callForm(id)))),
      callsChart(daily, p.from, p.to, chartWidth())),
    goodKeywords(site)];
}

// Search Console shows nothing about other sites, so these open Google itself.
const lookups = (keyword, site) => { const c = L.domainCountry(site.domain), q = encodeURIComponent(keyword), out = (t, href) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, t);
  return h("p", { class: "row noprint" }, out("See who ranks on Google", `https://www.google.com/search?q=${q}${c ? "&gl=" + c : ""}`), out("See demand on Google Trends", `https://trends.google.com/trends/explore?q=${q}${c ? "&geo=" + c.toUpperCase() : ""}`)); };

function goodKeywords(site) {
  const box = h("div"), note = h("p", { class: "muted" }), tabs = h("div", { class: "tabs noprint", role: "tablist" }), page = (p) => h("span", { class: "pill p" + pageKey({ position_now: p }) }, "Page " + gPage(p));
  const wait = () => box.replaceChildren(h("p", { class: "empty" }, "Loading…"));
  const kinds = {
    near: { name: "Close to the top", note: "You are at position 4 to 20 for these. A little work can bring them up. Last 90 days, most seen first.", async show() {
      const [ks, vols] = await Promise.all([store.keywordReport(site.id, 90), store.volumes(site.id)]), V = new Map(vols.map((v) => [v.id, v])), size = (k) => V.get(k.id)?.volume ?? -1;
      const list = ks.filter((k) => k.position_now > 3 && k.position_now <= 20).sort((x, y) => size(y) - size(x) || y.impressions - x.impressions);
      return list.length ? shortTable([{ t: "Keyword" }, { t: "Google page" }, { t: "Position", n: 1 }, { t: "Times seen", n: 1 }, ...(V.size ? [{ t: "Searches a month", n: 1 }] : [])],
        list.map((k) => [h("button", { class: "link", type: "button", onclick: guard(() => keywordDialog(k, site)) }, k.keyword), page(k.position_now), h("b", {}, pos(k.position_now)), fmt(k.impressions), ...(V.size ? [V.has(k.id) ? fmt(V.get(k.id).volume) : "–"] : [])]))
        : h("p", { class: "empty" }, "No keyword is at position 4 to 20 yet."); } },
    fresh: { name: "New keywords", note: "People already see you for these searches, but you do not track them yet. Last 90 days, most seen first.", async show() {
      const { ideas } = await store.google({ action: "ideas", site_id: site.id });
      const add = (keyword) => btn("Track", async (e) => { const b = e.currentTarget; await store.addKeywords(site.id, [keyword]); b.replaceWith(h("span", { class: "pill st-up" }, "Added")); });
      return ideas.length ? shortTable([{ t: "Keyword" }, { t: "Google page" }, { t: "Position", n: 1 }, { t: "Times seen", n: 1 }, { t: "" }], ideas.map((x) => [x.keyword, page(x.position), h("b", {}, pos(x.position)), fmt(x.impressions), add(x.keyword)]))
        : h("p", { class: "empty" }, "Every search Google reported for this site is already tracked."); } } };
  const open = async (key) => {
    state.good = key; note.textContent = kinds[key].note; wait();
    tabs.replaceChildren(...Object.entries(kinds).map(([k, x]) => h("button", { type: "button", role: "tab", "aria-selected": String(k === key), onclick: () => { open(k); tabs.querySelector("[aria-selected=true]").focus({ preventScroll: true }); } }, x.name)));
    let out; try { out = await kinds[key].show(); } catch (e) { out = h("p", { class: "empty" }, "Could not load: " + e.message); }
    if (state.good === key) box.replaceChildren(out);
  };
  open(state.good || "near");
  return h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Good keywords to work on"), h("div", { class: "noprint" }, btn("Add search volume", () => volumeForm(site)))), tabs, note, box);
}

// Reads a Google Keyword Planner download: fills in tracked keywords, then offers the rest.
function volumeForm(site) {
  const box = h("div"), file = h("input", { type: "file", accept: ".csv,.tsv,.txt", required: true });
  dialog("Volume and competitor keywords for " + site.name,
    h("ol", {}, h("li", {}, "Open ", h("a", { href: "https://ads.google.com/aw/keywordplanner/home", target: "_blank", rel: "noopener noreferrer" }, "Google Keyword Planner"), " (free, needs a Google Ads account, no ad has to run)."),
      h("li", {}, "For volume: choose “Get search volume and forecasts” and paste your keywords. ", btn("Copy my keywords", async () => { await navigator.clipboard.writeText((await store.keywordReport(site.id, 30)).map((k) => k.keyword).join("\n")); toast("Keywords copied"); })),
      h("li", {}, "For a competitor: choose “Discover new keywords”, then “Start with a website”, and enter the competitor’s address."), h("li", {}, "Download the list as .csv and choose it here.")),
    h("form", { onsubmit: guard(async () => {
      const rows = L.parseVolumes(L.decodeText(await file.files[0].arrayBuffer()));
      if (!rows.length) return box.replaceChildren(h("p", { class: "down" }, "This file has no keyword and monthly searches columns."));
      const have = new Set((await store.keywordReport(site.id, 30)).map((k) => k.keyword)), mine = rows.filter((r) => have.has(r.keyword)), rest = rows.filter((r) => !have.has(r.keyword)).slice(0, 200);
      if (mine.length) await store.saveVolumes(site.id, mine);
      await render();
      const checks = rest.map((r) => h("input", { type: "checkbox", "aria-label": "Track " + r.keyword }));
      box.replaceChildren(h("p", {}, `Volume saved for ${fmt(mine.length)} tracked keywords.`), ...(rest.length ? [h("p", {}, `${fmt(rest.length)} more keywords in the file. Tick the ones to track:`),
        h("div", { style: "max-height:300px;overflow:auto" }, table([{ t: "" }, { t: "Keyword" }, { t: "Searches a month", n: 1 }, { t: "Ad competition" }], rest.map((r, i) => [checks[i], r.keyword, fmt(r.volume), r.competition || "–"]))),
        h("p", {}, btn("Track ticked keywords", async () => { const pick = rest.filter((r, i) => checks[i].checked); if (!pick.length) return toast("Tick at least one keyword"); await store.saveVolumes(site.id, pick); $("dlg").close(); toast(`${fmt(pick.length)} keywords added`); await render(); }, "main"))] : []));
    }) }, field("Keyword Planner file", file), h("div", {}, h("button", { class: "btn main" }, "Read file"))), box);
}

async function keywordDialog(k, site) {
  const rows = await store.history(k.id, L.addDays(L.today(), -180));
  dialog(k.keyword,
    h("p", { class: "muted" }, "Average position, last 180 days. Higher on the chart is better."), lookups(k.keyword, site),
    rows.length ? rankChart(rows, Math.min(674, innerWidth - 70)) : h("p", { class: "empty" }, "Google has not shown this site for this keyword yet."),
    rows.length > 0 && h("details", {}, h("summary", {}, "Show as table"), h("div", { style: "max-height:260px;overflow:auto" }, table([{ t: "Date" }, { t: "Position", n: 1 }, { t: "Clicks", n: 1 }, { t: "Impressions", n: 1 }],
      [...rows].reverse().map((r) => [r.date, pos(r.position), fmt(r.clicks), fmt(r.impressions)])))),
    h("p", {}, btn("Stop tracking this keyword", async () => { if (!confirm(`Delete "${k.keyword}" and its ranking history?`)) return; await store.deleteKeyword(k.id); $("dlg").close(); await reload(); }, "danger")));
}

async function callsPage() {
  const p = L.callPeriod(state.period, L.today()), one = state.callSite || undefined;
  const [daily, by, entries] = await Promise.all([store.callsDaily(p.from, p.to, one), store.callsBySite(p), store.callEntries(p.from, p.to, one)]);
  const rows = by.filter((x) => !one || x.site_id === one).sort((a, b) => b.calls - a.calls), pl = PERIODS.find((r) => r[0] === state.period)[1];
  return [
    h("div", { class: "head" }, h("h1", {}, "Calls"), h("div", { class: "row noprint" }, btn("Add calls", () => callForm(one), "main"), btn("Import list", () => callImport()),
      btn("Export CSV", () => download(`calls-${p.from}-to-${p.to}.csv`, [["Site", "Calls", "Before"], ...rows.map((r) => [siteName(r.site_id), Number(r.calls), Number(r.prev_calls)])])), btn("Print / PDF", () => print()))),
    h("div", { class: "row noprint", style: "margin-bottom:20px" }, select(PERIODS, state.period, set("period"), "Call period"), select([["", "All sites"], ...sites.map((x) => [x.id, x.name])], state.callSite, set("callSite"), "Site")),
    h("div", { class: "stats" }, stat(pl, fmt(total(rows, "calls")), `${L.fmtDate(p.from)} – ${L.fmtDate(p.to)}`, "call", "call"), stat("Compared with", fmt(total(rows, "prev_calls")), p.vs)),
    h("section", { class: "card" }, h("h2", {}, state.period === "90" ? "Calls per week" : "Calls per day"), callsChart(daily, p.from, p.to, chartWidth())),
    h("section", { class: "card" }, h("h2", {}, "By site"), table([{ t: "Site" }, { t: "Calls", n: 1 }, { t: "Before", n: 1 }, { t: "Change", n: 1 }], rows.map((r) => [siteName(r.site_id), fmt(r.calls), fmt(r.prev_calls), callDelta(r.calls, r.prev_calls)]))),
    h("section", { class: "card noprint" }, h("h2", {}, "Entries"), entries.length ? table([{ t: "Date" }, { t: "Site" }, { t: "Source" }, { t: "Calls", n: 1 }, { t: "Note" }, { t: "" }],
      entries.map((c) => [c.call_date, siteName(c.site_id), c.source, fmt(c.count), c.note || "", btn("Delete", async () => { if (confirm(`Delete this entry of ${c.count} calls?`)) { await store.deleteCall(c.id); await render(); } }, "danger")])) : h("p", { class: "empty" }, "No calls entered for this period."),
      entries.length === 100 && h("p", { class: "muted" }, "Showing the latest 100 entries."))];
}

// ---- forms ----
function siteForm(site) {
  const f = (name, props = {}) => h("input", { name, value: site?.[name] ?? "", ...props });
  dialog(site ? "Edit site" : "Add site", h("form", { onsubmit: guard(async (e) => {
    const v = Object.fromEntries(new FormData(e.target)), domain = L.cleanDomain(v.domain);
    const saved = await store.saveSite({ ...(site && { id: site.id }), name: v.name.trim(), domain, gsc_property: v.gsc_property.trim() || null, country: v.country.trim().toLowerCase() || null });
    $("dlg").close(); await reload(); if (!site) location.hash = "#/site/" + saved.id;
  }) },
    field("Name", f("name", { required: true })), field("Domain", f("domain", { required: true, placeholder: "example.com" })),
    field("Search Console property", f("gsc_property", { placeholder: "sc-domain:example.com  or  https://example.com/" })),
    field("Country code (empty = all countries)", f("country", { placeholder: "ind", pattern: "[A-Za-z]{3}", maxlength: 3 })),
    h("div", { class: "row" }, h("button", { class: "btn main" }, "Save site"), site && btn("Delete site", async () => {
      if (!confirm(`Delete ${site.name} with all its keywords, rankings and calls? This cannot be undone.`)) return;
      await store.deleteSite(site.id); $("dlg").close(); location.hash = "#/"; await reload(); }, "danger"))));
}
const filePick = (target) => h("input", { type: "file", accept: ".csv,.txt", "aria-label": "Choose file", onchange: async (e) => { if (e.target.files[0]) target.value = await e.target.files[0].text(); } });
function keywordForm(site) {
  const ta = h("textarea", { required: true, "aria-label": "Keywords" });
  dialog("Add keywords to " + site.name, h("form", { onsubmit: guard(async () => {
    const n = await store.addKeywords(site.id, L.cleanKeywords(ta.value)); $("dlg").close(); toast(`${n} new keywords added`); await reload(); }) },
    h("p", { class: "muted" }, "One keyword per line. You can paste a column from Excel. Keywords already added are skipped."), ta, filePick(ta), h("div", {}, h("button", { class: "btn main" }, "Add keywords"))));
}
function callForm(siteId) {
  dialog("Add calls", h("form", { onsubmit: guard(async (e) => {
    const v = Object.fromEntries(new FormData(e.target));
    await store.saveCalls([{ site_id: v.site_id, call_date: v.call_date, source: v.source, count: +v.count, note: v.note.trim() || null }]); $("dlg").close(); toast("Calls saved"); await render(); }) },
    h("div", { class: "fields" },
      field("Site", h("select", { name: "site_id", required: true }, sites.map((x) => h("option", { value: x.id, selected: x.id === siteId }, x.name)))),
      field("Date", h("input", { type: "date", name: "call_date", required: true, value: L.today(), max: L.today() })),
      field("Source", h("select", { name: "source" }, ["Phone", "WhatsApp", "Google Business", "Website form"].map((x) => h("option", {}, x)))),
      field("Calls that day", h("input", { type: "number", name: "count", min: 0, step: 1, required: true }))),
    field("Note (optional)", h("input", { name: "note" })),
    h("p", { class: "muted" }, "Enter the day’s total. Saving the same site, date and source again replaces the old number."), h("div", {}, h("button", { class: "btn main" }, "Save calls"))));
}
function callImport() {
  const ta = h("textarea", { required: true, "aria-label": "Calls", placeholder: "example.com,2026-12-01,5,Phone" }), err = h("div", { class: "down" });
  dialog("Import calls", h("form", { onsubmit: guard(async () => {
    const { rows, errors } = L.parseCalls(ta.value, sites);
    if (errors.length) return err.replaceChildren(h("p", {}, `Nothing imported. Fix ${errors.length} line(s):`), h("ul", {}, errors.slice(0, 8).map((x) => h("li", {}, x))));
    if (!rows.length) return toast("No rows found");
    await store.saveCalls(rows); $("dlg").close(); toast(`Saved: ${rows.length}`); await render(); }) },
    h("p", { class: "muted" }, "Columns: site, date, calls, source. Dates as 2026-12-05 or 05/12/2026 (day first). Paste from Excel or choose a CSV. The same site, date and source replaces the old number."), ta, filePick(ta), err, h("div", {}, h("button", { class: "btn main" }, "Import calls"))));
}
function loginPage(notMember) {
  $("nav").replaceChildren();
  $("app").replaceChildren(h("section", { class: "card login" }, h("h1", {}, "Log in"), notMember
    ? h("div", {}, h("p", {}, "This account is not on the members list. Add it in Supabase (setup guide, step 2)."), btn("Log out", async () => { await store.logout(); loginPage(); }))
    : loginForm()));
}
function loginForm() {
  const email = h("input", { type: "email", name: "email", required: true, autocomplete: "username" }), note = h("p", { role: "status" }, linkError);
  linkError = "";
  const send = h("button", { class: "btn main" }, "Email me a login link");
  return h("div", {},
    h("form", { onsubmit: guard(async () => {
      send.disabled = true; note.textContent = "Sending…";
      try { await store.emailLink(email.value.trim()); note.textContent = "Link sent. Open the newest email on this device and click the link in it."; }
      catch (e) {
        note.textContent = /rate limit|security purposes/i.test(e.message) ? "Too many emails were sent. Wait a while, then try again, or use your password."
          : /signups not allowed/i.test(e.message) ? "No dashboard user has this email address." : "Could not send the link: " + e.message;
      } finally { send.disabled = false; } }) },
      field("Email", email), send, note),
    h("details", {}, h("summary", {}, "Use a password instead"),
      h("form", { onsubmit: guard(async (e) => {
        if (!email.reportValidity()) return;
        await store.login(email.value.trim(), new FormData(e.target).get("password")); await start(); }) },
        field("Password", h("input", { type: "password", name: "password", required: true, autocomplete: "current-password" })), h("button", { class: "btn" }, "Log in"))));
}

let run = 0;
async function render() {
  const me = ++run, [, page, id] = location.hash.split("/");
  if (page === "site" && sites.some((x) => x.id === id)) choose(id);
  const links = [["", "Overview", "#/"], ["calls", "Calls", "#/calls"]];
  $("nav").replaceChildren(...links.map(([k, t, href]) => h("a", { href, "aria-current": (page === "site" ? "" : page || "") === k ? "page" : null }, t)),
    ...(store.demo ? [] : [h("button", { class: "link", type: "button", style: "margin-left:auto", onclick: guard(async () => { await store.logout(); loginPage(); }) }, "Log out")]));
  hideTip();
  try {
    const kids = await (page === "calls" ? callsPage() : sitePage());
    if (me === run) $("app").replaceChildren(...kids.filter(Boolean));
  } catch (e) { if (me === run) $("app").replaceChildren(h("p", { class: "empty" }, "Could not load: " + e.message)); }
}
async function reload() { sites = await store.sites(); await render(); }
async function start() {
  if (!store.demo) { const st = await store.session(); if (st !== "ok") return loginPage(st === "notmember"); }
  else $("banner").textContent = "Demo: all sites and numbers here are made up, and changes disappear on refresh.";
  if (back.code) { const { code, state } = back; back = {}; toast("Connecting Google…"); await store.google({ action: "finish", code, state, redirect: here() }); await reload(); return syncAll(); }
  await reload();
}

// Google sends the owner back here with a one-time code.
let back = Object.fromEntries(new URLSearchParams(location.search));
if (back.code || back.error) history.replaceState(null, "", location.pathname);
// An expired or already used login link comes back with the error in the address.
let linkError = new URLSearchParams(location.hash.slice(1)).get("error_description") ? "That login link has expired or was already used. Send a new one." : "";
if (linkError) history.replaceState(null, "", location.pathname);
store = SUPABASE_URL && SUPABASE_KEY ? (await import("./db.js?v=7")).supabaseStore(SUPABASE_URL, SUPABASE_KEY) : (await import("./demo.js?v=7")).demoStore();
addEventListener("hashchange", () => { state.search = ""; state.filter = "all"; state.gpage = null; $("dlg").close(); if (sites.length || store.demo) { render(); scrollTo(0, 0); } });
let rz; let lastW = innerWidth; addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rz); rz = setTimeout(() => sites.length && !$("dlg").open && render(), 200); });
start().catch(async (e) => { toast(e.message); if (sites.length === 0) await reload().catch(() => {}); });

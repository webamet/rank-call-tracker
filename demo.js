// In-memory stand-in for the database, with made-up data. Mirrors supabase/schema.sql.
import { today, addDays } from "./lib.js";

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let n = 0;
const uid = () => "demo-" + ++n;

export function demoStore(now = today()) {
  const sites = [], keywords = [], rankings = [], calls = [];
  const data = { sites, keywords, rankings, calls };
  const base = [
    ["Sunrise Dental", "sunrise-dental.example", ["dentist", "teeth whitening", "root canal cost", "dental implant", "braces price", "kids dentist"]],
    ["Metro Plumbing", "metro-plumbing.example", ["plumber", "pipe leak repair", "bathroom fitting", "water tank cleaning", "24 hour plumber", "drain cleaning"]],
    ["GreenLeaf Pest Control", "greenleaf-pest.example", ["pest control", "termite treatment", "cockroach control", "bed bug treatment", "mosquito control", "rat control"]],
    ["CoolAir Service", "coolair-service.example", ["ac repair", "ac installation", "ac gas refill", "fridge repair", "ac service price", "split ac cleaning"]],
    ["Star Packers", "star-packers.example", ["packers and movers", "house shifting", "office relocation", "bike transport", "local movers", "storage service"]],
  ];
  for (const [name, domain, terms] of base) {
    const s = { id: uid(), name, domain, gsc_property: "sc-domain:" + domain, country: null, last_sync_at: new Date().toISOString(), last_sync_error: null };
    sites.push(s);
    for (const t of terms) for (const suffix of ["", " near me", " kolkata"]) {
      const k = { id: uid(), site_id: s.id, keyword: t + suffix };
      keywords.push(k);
      if (rnd() < 0.1) continue; // never shown in search
      let pos = 2 + rnd() * 35; const drift = (rnd() - 0.55) * 0.22, vol = 5 + rnd() * 90;
      for (let d = 180; d >= 3; d--) {
        pos = Math.max(1, Math.min(70, pos + drift + (rnd() - 0.5) * 1.2));
        if (rnd() < pos / 140) continue;
        const impressions = Math.max(1, Math.round(vol * (0.6 + rnd() * 0.8)));
        rankings.push({ keyword_id: k.id, date: addDays(now, -d), position: Math.round(pos * 10) / 10, impressions, clicks: Math.round(impressions * 0.3 / (pos + 1)) });
      }
    }
    const rate = 1 + rnd() * 4;
    for (let d = 180; d >= 0; d--) for (const [source, f] of [["Phone", 1], ["WhatsApp", 0.4]]) {
      const count = Math.round(rate * f * rnd() * 2);
      if (count) calls.push({ id: uid(), site_id: s.id, call_date: addDays(now, -d), source, count, note: null });
    }
  }

  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const store = {
    demo: true, data,
    sites: async () => [...sites].sort((a, b) => a.name.localeCompare(b.name)),
    async saveSite(s) {
      if (sites.some((x) => x.domain === s.domain && x.id !== s.id)) throw new Error("This domain is already added");
      const old = sites.find((x) => x.id === s.id);
      if (old) return Object.assign(old, s);
      const row = { last_sync_at: null, last_sync_error: null, ...s, id: uid() }; sites.push(row); return row;
    },
    async deleteSite(id) {
      const ks = new Set(keywords.filter((k) => k.site_id === id).map((k) => k.id));
      const drop = (a, f) => { for (let i = a.length; i--;) if (f(a[i])) a.splice(i, 1); };
      drop(rankings, (r) => ks.has(r.keyword_id)); drop(keywords, (k) => k.site_id === id);
      drop(calls, (c) => c.site_id === id); drop(sites, (s) => s.id === id);
    },
    async addKeywords(site_id, list) {
      const have = new Set(keywords.filter((k) => k.site_id === site_id).map((k) => k.keyword));
      const add = list.filter((k) => !have.has(k));
      add.forEach((keyword) => keywords.push({ id: uid(), site_id, keyword })); return add.length;
    },
    async deleteKeyword(id) { keywords.splice(keywords.findIndex((k) => k.id === id), 1); },
    async keywordReport(siteId, days) {
      const ks = keywords.filter((k) => k.site_id === siteId), by = new Map(ks.map((k) => [k.id, []]));
      let to = null;
      for (const r of rankings) if (by.has(r.keyword_id)) { by.get(r.keyword_id).push(r); if (!to || r.date > to) to = r.date; }
      const avg = (a) => (sum(a, (r) => r.impressions) ? sum(a, (r) => r.position * r.impressions) / sum(a, (r) => r.impressions) : null);
      return ks.map((k) => {
        const rs = by.get(k.id), mid = to && addDays(to, -days), lo = to && addDays(to, -2 * days);
        const a = rs.filter((r) => r.date > mid), b = rs.filter((r) => r.date <= mid && r.date > lo);
        const cur = avg(a), prev = avg(b);
        const status = cur == null ? (prev == null ? "none" : "lost") : prev == null ? "new" : prev - cur >= 1 ? "up" : cur - prev >= 1 ? "down" : "steady";
        return { id: k.id, keyword: k.keyword, position_now: cur, position_prev: prev, clicks: sum(a, (r) => r.clicks), impressions: sum(a, (r) => r.impressions), status, data_to: to };
      }).sort((x, y) => (x.position_now ?? 1e9) - (y.position_now ?? 1e9) || x.keyword.localeCompare(y.keyword));
    },
    async rankOverview(days) {
      return Promise.all(sites.map(async (s) => {
        const k = await store.keywordReport(s.id, days), c = (f) => k.filter(f).length;
        return { site_id: s.id, keywords: k.length, found: c((x) => x.position_now != null), top3: c((x) => x.position_now != null && x.position_now <= 3), top10: c((x) => x.position_now != null && x.position_now <= 10),
          up: c((x) => x.status === "up"), down: c((x) => x.status === "down"), clicks: sum(k, (x) => x.clicks), data_to: k[0]?.data_to ?? null };
      }));
    },
    history: async (id, from) => rankings.filter((r) => r.keyword_id === id && r.date >= from),
    async callsDaily(from, to, site) {
      const m = new Map();
      for (const c of calls) if (c.call_date >= from && c.call_date <= to && (!site || c.site_id === site)) m.set(c.call_date, (m.get(c.call_date) || 0) + c.count);
      return [...m].sort().map(([date, calls]) => ({ date, calls }));
    },
    callsBySite: async (p) => sites.map((s) => {
      const t = (a, b) => sum(calls.filter((c) => c.site_id === s.id && c.call_date >= a && c.call_date <= b), (c) => c.count);
      return { site_id: s.id, calls: t(p.from, p.to), prev_calls: t(p.pfrom, p.pto) };
    }),
    callEntries: async (from, to, site) => calls.filter((c) => c.call_date >= from && c.call_date <= to && (!site || c.site_id === site))
      .sort((a, b) => b.call_date.localeCompare(a.call_date)).slice(0, 100),
    async saveCalls(rows) {
      for (const r of rows) {
        const old = calls.find((c) => c.site_id === r.site_id && c.call_date === r.call_date && c.source === r.source);
        if (old) Object.assign(old, r); else calls.push({ id: uid(), note: null, ...r });
      }
    },
    async deleteCall(id) { calls.splice(calls.findIndex((c) => c.id === id), 1); },
    async google(b) {
      if (b?.action !== "ideas") throw new Error("Demo mode: connect Supabase and Search Console first");
      const w = keywords.find((k) => k.site_id === b.site_id)?.keyword || "service";
      return { ideas: ["best", "cheap", "local", "emergency"].map((x, i) => ({ keyword: `${x} ${w}`, clicks: 6 - i, impressions: 400 - i * 90, position: 6.4 + i * 5 })) };
    },
    volumes: async (site_id) => keywords.filter((k) => k.site_id === site_id && k.volume != null).map(({ id, volume, competition }) => ({ id, volume, competition })),
    async saveVolumes(site_id, rows) {
      for (const r of rows) { const old = keywords.find((k) => k.site_id === site_id && k.keyword === r.keyword); if (old) Object.assign(old, r); else keywords.push({ id: uid(), site_id, ...r }); }
    },
  };
  return store;
}

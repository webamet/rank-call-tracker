// Dates are plain 'YYYY-MM-DD' strings, computed in UTC so they never shift.
const p2 = (n) => String(n).padStart(2, "0");
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const addDays = (s, n) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const monthStart = (s) => s.slice(0, 8) + "01";
export const weekStart = (s) => addDays(s, -((new Date(s).getUTCDay() + 6) % 7)); // Monday
export const monthBack = (s) => { // same day last month, clamped to that month's end
  const end = addDays(monthStart(s), -1);
  return end.slice(0, 8) + p2(Math.min(+s.slice(8), +end.slice(8)));
};
const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (s) => (s ? `${+s.slice(8, 10)} ${M[+s.slice(5, 7) - 1]}` : "–");

// Every period is compared with the same number of days in the period before it.
export function callPeriod(name, t) {
  const w = weekStart(t), m = monthStart(t), lm = addDays(m, -1);
  switch (name) {
    case "week": return { from: w, to: t, pfrom: addDays(w, -7), pto: addDays(t, -7), vs: "same days last week" };
    case "lastweek": return { from: addDays(w, -7), to: addDays(w, -1), pfrom: addDays(w, -14), pto: addDays(w, -8), vs: "the week before" };
    case "month": return { from: m, to: t, pfrom: monthStart(lm), pto: monthBack(t), vs: "same days last month" };
    case "lastmonth": return { from: monthStart(lm), to: lm, pfrom: monthStart(addDays(monthStart(lm), -1)), pto: addDays(monthStart(lm), -1), vs: "the month before" };
    default: return { from: addDays(t, -89), to: t, pfrom: addDays(t, -179), pto: addDays(t, -90), vs: "previous 90 days" };
  }
}

export function parseDate(s) { // 2026-12-05, 05/12/2026 or 5-12-2026 (day first)
  s = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) [, d, mo, y] = m;
  else return null;
  const iso = `${y}-${p2(+mo)}-${p2(+d)}`, t = Date.parse(iso);
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : null;
}

export function parseTable(text) { // CSV, or cells pasted from Excel (tabs)
  text = text.replace(/^\uFEFF/, "");
  const sep = text.includes("\t") ? "\t" : ",";
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === "") q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  row.push(cell); rows.push(row);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

export const cleanDomain = (s) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
export const cleanKeywords = (text) =>
  [...new Set(text.split(/\r?\n/).map((l) => l.replace(/^\uFEFF/, "").trim().replace(/^"(.*)"$/, "$1").trim().toLowerCase()).filter(Boolean))];

// Columns: site, date, calls, source (optional). Rows that repeat are added together.
export function parseCalls(text, sites) {
  const bySite = new Map(sites.flatMap((s) => [[cleanDomain(s.domain), s.id], [s.name.toLowerCase(), s.id]]));
  const out = new Map(), errors = [];
  parseTable(text).forEach((r, i) => {
    const date = parseDate(r[1] || "");
    if (i === 0 && !date && !/\d/.test(r[2] || "")) return; // header
    const site_id = bySite.get((r[0] || "").toLowerCase()) || bySite.get(cleanDomain(r[0] || ""));
    const n = /^\d+$/.test(r[2] || "") ? +r[2] : null;
    if (!site_id) return errors.push(`Line ${i + 1}: site "${r[0]}" not found`);
    if (!date) return errors.push(`Line ${i + 1}: date "${r[1] || ""}" not understood`);
    if (n === null) return errors.push(`Line ${i + 1}: calls must be a whole number`);
    const source = r[3] || "Phone", key = [site_id, date, source].join("|");
    const have = out.get(key);
    if (have) have.count += n; else out.set(key, { site_id, call_date: date, source, count: n });
  });
  return { rows: [...out.values()], errors };
}

export const toCsv = (rows) => "\uFEFF" + rows.map((r) => r.map((v) => {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@]/.test(s)) s = "'" + s; // stop Excel running it as a formula
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(",")).join("\r\n");

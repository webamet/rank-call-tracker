import { createClient } from "./supabase-lib.js";

export function supabaseStore(url, key) {
  const sb = createClient(url, key);
  const ok = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
  return {
    demo: false,
    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return "login";
      return (await ok(sb.rpc("is_member"))) ? "ok" : "notmember";
    },
    login: (email, password) => ok(sb.auth.signInWithPassword({ email, password })),
    // Emails a one-time login link. Never creates an account for an unknown address.
    emailLink: (email) => ok(sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } })),
    logout: () => sb.auth.signOut(),
    sites: () => ok(sb.from("sites").select("*").order("name")),
    saveSite: ({ id, ...s }) => ok((id ? sb.from("sites").update(s).eq("id", id) : sb.from("sites").insert(s)).select().single()),
    deleteSite: (id) => ok(sb.from("sites").delete().eq("id", id)),
    addKeywords: async (site_id, list) => (await ok(sb.from("keywords")
      .upsert(list.map((keyword) => ({ site_id, keyword })), { onConflict: "site_id,keyword", ignoreDuplicates: true }).select("id"))).length,
    volumes: (site_id) => ok(sb.from("keywords").select("id, volume, competition").eq("site_id", site_id).not("volume", "is", null)),
    saveVolumes: (site_id, rows) => ok(sb.from("keywords").upsert(rows.map((r) => ({ site_id, ...r })), { onConflict: "site_id,keyword" })),
    deleteKeyword: (id) => ok(sb.from("keywords").delete().eq("id", id)),
    keywordReport: (p_site, p_days) => ok(sb.rpc("keyword_report", { p_site, p_days })),
    rankOverview: (p_days) => ok(sb.rpc("rank_overview", { p_days })),
    history: (id, from) => ok(sb.from("rankings").select("date, position, clicks, impressions").eq("keyword_id", id).gte("date", from).order("date")),
    callsDaily: (p_from, p_to, p_site = null) => ok(sb.rpc("calls_daily", { p_from, p_to, p_site })),
    callsBySite: (p) => ok(sb.rpc("calls_by_site", { p_from: p.from, p_to: p.to, p_prev_from: p.pfrom, p_prev_to: p.pto })),
    callEntries: (from, to, site) => {
      let q = sb.from("calls").select("*").gte("call_date", from).lte("call_date", to).order("call_date", { ascending: false }).limit(100);
      if (site) q = q.eq("site_id", site);
      return ok(q);
    },
    saveCalls: (rows) => ok(sb.from("calls").upsert(rows, { onConflict: "site_id,call_date,source" })),
    deleteCall: (id) => ok(sb.from("calls").delete().eq("id", id)),
    async google(body) {
      const { data, error } = await sb.functions.invoke("gsc-sync", { body });
      if (error) { const b = await error.context?.json?.().catch(() => null); throw Object.assign(new Error(b?.error || error.message), { code: b?.code }); }
      return data;
    },
  };
}

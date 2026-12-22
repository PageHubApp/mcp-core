/**
 * Where a site's leads and sales came from, and what is reported back to ad platforms: `get_lead_sources`,
 * `get_conversion_setup` and `set_conversion_rule`. Wraps `/api/v1/sites/:id/attribution/report` and
 * `/api/v1/sites/:id/conversions` (app repo: docs/features/ad-attribution.md). Connecting a platform, its token and the
 * owner's permission stay in the dashboard.
 */
const { apiFetch, upgradeHint } = require("../core/api-fetch");
const { getActiveTarget } = require("../helpers/target");
const { quoted } = require("../helpers/visitor-text");

const text = t => ({ content: [{ type: "text", text: t }] });
const siteUrl = args => `/api/v1/sites/${encodeURIComponent(getActiveTarget(args).id)}`;
const lines = list => list.filter(Boolean).join("\n");

/** A refusal is an error code and a plain-English `message`; the message is what gets passed on. */
async function call(url, opts) {
  try {
    return await apiFetch(url, opts);
  } catch (err) {
    const b = err?.body || {};
    if (!b.message) throw err;
    throw Object.assign(new Error(`${b.message}${upgradeHint({ ...b, ...(b.error === "plan_required" ? { code: b.error } : {}) }, err.siteId)}`), { status: err.status, body: b });
  }
}

const money = totals => Object.entries(totals).map(([currency, minor]) => `${minor} ${currency.toUpperCase()}`).join(" + ");

function rowText(r) {
  const parts = [
    r.visits == null ? "" : `${r.visits} visits`,
    `${r.leads} leads`,
    r.calls ? `${r.calls} calls` : "",
    `${r.booked} booked`,
    `${r.orders} orders${money(r.revenue) ? ` (${money(r.revenue)})` : ""}`,
    r.won ? `${r.won} deals won${money(r.wonValue) ? ` (${money(r.wonValue)})` : ""}` : "",
  ];
  return parts.filter(Boolean).join(", ");
}
/** Rows are named by visitors' own links, so a name is quoted like anything else they typed. */
const rowName = (key, group) => {
  if (key === "(none)") return "No record of a visit";
  if (key === "(not set)") return "Not given in the link";
  if (group !== "source") return quoted(key);
  const [channel, ...source] = key.split("|");
  return source.join("|") ? `${quoted(source.join("|"))} (${channel})` : channel;
};

function ruleText(r) {
  const to = Object.entries(r.targets).filter(([, t]) => t.on || t.target).map(([id, t]) => `${id} ${t.target || "(no target)"} ${t.on ? "ON" : "off"}`);
  return `  ${r.event}: ${to.join(" | ") || "not sent"}${r.value ? ` | worth ${r.value} ${r.currency}` : ""}`;
}

function setupText(v) {
  return lines([
    v.available ? "" : "This site's plan doesn't send results to ad platforms. Seeing where leads come from works on every plan.",
    ...v.destinations.map(d => `• ${d.label} [${d.id}]: ${d.connected ? "connected" : "not connected"}, ${d.enabled ? "ON" : "off"}${d.trouble ? ` | PROBLEM: ${d.trouble}` : ""}`),
    `Owner's permission to share details: ${v.attested ? "given" : "not given yet"}. Cookie choice asked: ${v.consentMode === "off" ? "no" : v.consentMode === "eu" ? "in the EU and UK" : "everywhere"}.`,
    "Results:",
    ...v.rules.map(ruleText),
    `Last 30 days: ${Object.entries(v.counts).map(([s, n]) => `${n} ${s}`).join(", ")}`,
    ...v.recent.slice(0, 10).map(s => `  ${s.at} ${s.event} → ${s.destination}: ${s.status}${s.reason ? ` (${s.reason})` : ""} [contactId: ${s.contactId}]`),
    v.destinations.some(d => !d.connected) || !v.attested ? "Connecting a platform and giving permission are done by the owner in the dashboard: Analytics > Leads > Send results to ads." : "",
  ]);
}

module.exports = {
  /** @param {object} args - { id?, from?, to?, touch?, group? } */
  async get_lead_sources(args = {}) {
    const query = new URLSearchParams(["from", "to", "touch", "group"].filter(k => args[k]).map(k => [k, String(args[k])]));
    const r = await call(`${siteUrl(args)}/attribution/report${query.size ? `?${query}` : ""}`);
    return text(
      lines([
        `Leads ${r.from} to ${r.to}, by ${r.group}, counted on each person's ${r.touch === "last" ? "newest visit from marketing" : "first visit"}. Money is in minor units, before refunds.`,
        ...r.rows.map(row => `• ${rowName(row.key, r.group)}: ${rowText(row)}`),
        r.moreRows ? `…and ${r.moreRows} more rows, counted in the total.` : "",
        r.rows.length ? `Total: ${rowText(r.totals)}` : "No leads in this range.",
        r.capped ? "There are more people than one report reads, so only the newest are counted. Use a shorter range." : "",
      ])
    );
  },

  /** @param {object} args - { id? } */
  async get_conversion_setup(args = {}) {
    return text(setupText(await call(`${siteUrl(args)}/conversions`)));
  },

  /** @param {object} args - { id?, event, meta?, google?, value?, currency? } */
  async set_conversion_rule(args = {}) {
    const url = `${siteUrl(args)}/conversions`;
    if (!args.event) throw new Error("event is required. Nothing was changed.");
    if (["meta", "google", "value", "currency"].every(k => args[k] === undefined)) throw new Error("Nothing to change: pass meta, google, value or currency.");
    const { rules } = await call(url);
    const now = rules.find(r => r.event === args.event);
    if (!now) throw new Error(`Unknown event. Use one of: ${rules.map(r => r.event).join(", ")}. Nothing was changed.`);
    const rule = {
      ...now,
      ...(args.value !== undefined ? { value: args.value || null } : {}),
      ...(args.currency !== undefined ? { currency: args.currency } : {}),
      targets: { meta: { ...now.targets.meta, ...args.meta }, google: { ...now.targets.google, ...args.google } },
    };
    const view = await call(url, { method: "PUT", body: { rule } });
    const off = view.destinations.filter(d => rule.targets[d.id]?.on && !d.enabled).map(d => d.label);
    return text(lines(["Saved.", ruleText(view.rules.find(r => r.event === args.event)), off.length ? `Nothing is sent to ${off.join(" or ")} yet: the owner turns it on in the dashboard, Analytics > Leads > Send results to ads.` : ""]));
  },
};

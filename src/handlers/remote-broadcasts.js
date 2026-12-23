/**
 * A site's broadcasts, one marketing email to a group of its list: `list_broadcasts`, `set_broadcast`, `send_broadcast`
 * and `delete_broadcast`. Wraps `/api/v1/sites/:id/broadcasts*`, the routes the dashboard's Broadcasts screen uses (app
 * repo: docs/features/newsletters.md). A series of emails is an automation.
 */
const { apiFetch, upgradeHint } = require("../core/api-fetch");
const { getActiveTarget } = require("../helpers/target");
const { quoted } = require("../helpers/visitor-text");

const text = t => ({ content: [{ type: "text", text: t }] });
const baseUrl = args => `/api/v1/sites/${encodeURIComponent(getActiveTarget(args).id)}/broadcasts`;
const oneUrl = args => {
  if (!args.broadcastId) throw new Error("broadcastId is required (from list_broadcasts). Nothing was changed.");
  return `${baseUrl(args)}/${encodeURIComponent(args.broadcastId)}`;
};
const FIELDS = ["subject", "body", "audience", "audienceValue"];

/** The routes answer a refusal with an error code and a plain-English `message`; the message is what gets passed on. */
async function call(url, opts) {
  try {
    return await apiFetch(url, opts);
  } catch (err) {
    const b = err?.body || {};
    if (b.error === "maintenance") throw new Error(`PageHub is in maintenance, so edits are paused: ${b.message || "try again later"}. Nothing was changed; tell the user and stop.`);
    if (!b.message) throw err;
    const hint = b.error === "plan_required" ? upgradeHint({ code: b.error }, err.siteId) : "";
    throw Object.assign(new Error(`${b.message}${hint}`), { body: b });
  }
}

const people = n => `${n} ${n === 1 ? "person" : "people"}`;

function stateOf(b) {
  if (b.status === "scheduled") return `scheduled for ${b.scheduledFor}`;
  if (b.status === "sending") return `sending now, ${b.sent}${b.audienceSize ? ` of ${b.audienceSize}` : ""} so far`;
  if (b.status === "sent") return `sent ${b.sentAt} to ${people(b.sent)}${b.notSent ? `, ${b.notSent} not sent` : ""}`;
  if (b.status === "failed") return `didn't send: ${b.problem || "unknown reason"}`;
  return "draft";
}
const lineOf = b => `• broadcastId ${b.id} ${quoted(b.subject || "No subject", 200)} | ${b.audienceLabel} | ${stateOf(b)}`;

const countOf = (args, b) => call(`${baseUrl(args)}/audience?${new URLSearchParams({ audience: b.audience, ...(b.audienceValue ? { value: b.audienceValue } : {}) })}`);
/** The group's size now. A group that can't be read says why instead. */
async function groupLine(args, b) {
  try {
    const { label, recipients } = await countOf(args, b);
    return `${label}: ${people(recipients)} right now. Only people who agreed to marketing email are ever counted or sent to.`;
  } catch (err) {
    if (!err.body) throw err;
    return `It can't be sent to this group: ${err.message}`;
  }
}

module.exports = {
  /**
   * @param {object} args - { id?, broadcastId?, audience?, audienceValue?, cursor? }
   */
  async list_broadcasts(args = {}) {
    if (args.broadcastId) {
      const b = await call(oneUrl(args));
      return text([lineOf(b), ["draft", "scheduled", "failed"].includes(b.status) ? await groupLine(args, b) : "", "", `Subject: ${b.subject}`, "Message:", b.body].join("\n"));
    }
    if (args.audience) return text(await groupLine(args, args));
    const { broadcasts, nextCursor, feature, month, timezone } = await call(`${baseUrl(args)}${args.cursor ? `?cursor=${encodeURIComponent(args.cursor)}` : ""}`);
    return text(
      [
        broadcasts.length ? broadcasts.map(lineOf).join("\n") : "No broadcasts yet.",
        nextCursor ? `More: list_broadcasts({ cursor: "${nextCursor}" }).` : "",
        feature.enabled ? `This month: ${month.used} of ${month.limit} people.` : `Sending to the list needs Pro.${feature.drafts ? " Drafts and tests work." : ""}`,
        `The site's time zone is ${timezone}.`,
      ].filter(Boolean).join("\n")
    );
  },

  /**
   * @param {object} args - { id?, broadcastId?, subject?, body?, audience?, audienceValue?, test? }
   */
  async set_broadcast(args = {}) {
    const body = Object.fromEntries(FIELDS.filter(k => args[k] !== undefined).map(k => [k, args[k]]));
    const changes = Object.keys(body).length > 0;
    if (!changes && !(args.broadcastId && args.test)) throw new Error("Nothing to save: pass subject, body or audience. To only send a test, pass broadcastId and test: true.");
    const b = !changes ? await call(oneUrl(args)) : args.broadcastId ? await call(oneUrl(args), { method: "PATCH", body }) : await call(baseUrl(args), { method: "POST", body });
    const lines = [`${!changes ? "Not changed" : args.broadcastId ? "Draft saved" : "Draft added"}. Nothing went to the list.`, lineOf(b), await groupLine(args, b)];
    if (args.test) {
      try {
        const { sentTo } = await call(`${baseUrl(args)}/${b.id}/test`, { method: "POST", body: {} });
        lines.push(`Test sent to ${sentTo}.`);
      } catch (err) {
        if (!err.body) throw err;
        lines.push(`The test didn't go: ${err.message}`);
      }
    }
    return text(lines.join("\n"));
  },

  /**
   * @param {object} args - { id?, broadcastId, at?, cancel?, version? }
   */
  async send_broadcast(args = {}) {
    const url = `${oneUrl(args)}/send`;
    if (args.cancel) {
      if (args.at) throw new Error("Pass cancel or at, not both. Nothing was changed.");
      return text(`Taken off the schedule. It's a draft again.\n${lineOf(await call(url, { method: "DELETE" }))}`);
    }
    const b = await call(url, { method: "POST", body: { ...(args.at ? { at: args.at } : {}), ...(args.version ? { version: args.version } : {}) } });
    return text(`${args.at ? "Scheduled. The group is worked out again when it goes." : "It's going out now, in the background. list_broadcasts shows how far it is."}\n${lineOf(b)}`);
  },

  /**
   * @param {object} args - { id?, broadcastId }
   */
  async delete_broadcast(args = {}) {
    await call(oneUrl(args), { method: "DELETE" });
    return text(`Broadcast ${args.broadcastId} deleted.`);
  },
};

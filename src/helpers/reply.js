/** What a tool handler needs around one API call: the site's address, the call's refusal in words, and the answer. */
const { apiFetch, normalizeBaseUrl, upgradeHint } = require("../core/api-fetch");
const { getContext } = require("../core/context");
const { getActiveTarget } = require("./target");

const text = t => ({ content: [{ type: "text", text: t }] });
/** The lines that have something to say. */
const lines = list => list.filter(Boolean).join("\n");
/** The named arguments the caller actually passed. */
const given = (args, keys) => Object.fromEntries(keys.filter(k => args[k] !== undefined).map(k => [k, args[k]]));

const sitePath = (args, tail = "") => `/api/v1/sites/${encodeURIComponent(getActiveTarget(args).id)}${tail}`;
/** A dashboard address to give the person. */
const dashboardUrl = path => `${normalizeBaseUrl(getContext().apiBaseUrl) || "https://pagehub.dev"}${path}`;

const maintenanceError = body => new Error(`PageHub is in maintenance, so edits are paused: ${body.message || "try again later"}. Nothing was changed; tell the user and stop.`);

/**
 * `apiFetch` that throws a refusal in the API's own words, with the upgrade link after a plan cap. The error keeps
 * `status` and `body`. `pauses` says a maintenance freeze in full; `say` words the refusal from the answer.
 */
const refusalCall = ({ pauses = false, say = body => body.message } = {}) =>
  async function call(url, opts) {
    try {
      return await apiFetch(url, opts);
    } catch (err) {
      const body = err?.body || {};
      if (pauses && body.error === "maintenance") throw maintenanceError(body);
      if (!body.message) throw err;
      const hint = upgradeHint(body.error === "plan_required" ? { code: body.error } : body, err.siteId);
      throw Object.assign(new Error(`${say(body)}${hint}`), { status: err.status, body });
    }
  };

module.exports = { text, lines, given, sitePath, dashboardUrl, maintenanceError, refusalCall };

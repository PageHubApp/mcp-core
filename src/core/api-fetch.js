const { getContext } = require("./context");

/** Strip trailing slash from base URL. */
function normalizeBaseUrl(url) {
  if (url == null || url === "") return null;
  const s = String(url).trim().replace(/\/$/, "");
  return s || null;
}

/**
 * Where a capped site is upgraded. With a site: its Plan settings, which put that one site on Pro (checkout for it, or
 * a spare seat, or one more seat on an existing Pro plan). Without one: the pricing page.
 */
function pricingUrl(siteId) {
  const base = normalizeBaseUrl(getContext().apiBaseUrl) || "https://pagehub.dev";
  return siteId ? `${base}/dashboard/sites/${encodeURIComponent(siteId)}?settings=plan` : `${base}/pricing`;
}

/** The site a `/api/v1/sites/<id>/…` path is about, or null. */
function siteIdOfPath(pathStr) {
  const m = /^\/api\/v1\/sites\/([^/?#]+)/.exec(String(pathStr || ""));
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * What the agent says after a plan cap refused a call (app: `code: "plan_required"` or `upgrade: true`), "" otherwise.
 * Without it an agent quietly shrinks the request to fit the cap and the person never learns an upgrade lifts it.
 */
function upgradeHint(body, siteId) {
  if (body?.code !== "plan_required" && body?.upgrade !== true) return "";
  const where = siteId ? `by putting this site on Pro at ${pricingUrl(siteId)}` : `at ${pricingUrl()}`;
  return ` Tell the user the site owner can upgrade ${where} to lift this limit (give them that exact link), and ask how to go on. Don't quietly cut what they asked for to fit.`;
}

/**
 * Authenticated fetch against the PageHub API.
 * Reads apiKey and apiBaseUrl from the per-request context.
 */
async function apiFetch(pathStr, opts = {}) {
  const ctx = getContext();
  const apiKey = ctx.apiKey;
  if (!apiKey)
    throw new Error(
      "No API key configured. " +
        "Set PAGEHUB_API_KEY in your MCP server env config (from https://pagehub.dev/dashboard), then restart the MCP server."
    );
  const base = normalizeBaseUrl(ctx.apiBaseUrl) || "https://pagehub.dev";
  const url = `${base}${pathStr}`;
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    // Which surface made the edit ("mcp", "ai"), so site history and admin
    // activity can tell an agent's save from a direct API call. Attribution
    // only — never trusted for access.
    ...(ctx.client ? { "X-PageHub-Client": ctx.client } : {}),
    // Review mode (the dashboard chat with the editor open): file reads show, and file writes go into, the staged AI
    // draft the person keeps or discards (app repo: docs/features/html-first-ai-mcp.md). Only the files routes read it.
    ...(ctx.stageFileEdits ? { "X-PageHub-Stage": "review" } : {}),
    // Where a person agreed to send the site's forms, on a pressed chat card. Only the files routes read it.
    ...(ctx.approvedFormDestinations?.length ? { "X-PageHub-Form-Destinations": encodeURIComponent(JSON.stringify(ctx.approvedFormDestinations)) } : {}),
    ...(opts.headers || {}),
  };

  // Single silent retry on STALE_REVISION: swap in the server's current
  // updatedAt/version and replay. Most races inside an agent turn come from
  // rapid back-to-back tool calls where the caller's stored expectedUpdatedAt
  // just missed the previous write — retrying is strictly safer than surfacing
  // the error and letting the model pivot strategy (see AI-LOGS pattern
  // where STALE errors triggered delete+reapply loops).
  async function doFetch(bodyObj) {
    const resp = await fetch(url, {
      ...opts,
      headers,
      body: bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined,
    });
    const text = await resp.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { error: text || `API ${resp.status}: ${resp.statusText}` };
    }
    return { resp, json };
  }

  let bodyObj = opts.body;
  let { resp, json } = await doFetch(bodyObj);

  if (
    !resp.ok &&
    json?.code === "STALE_REVISION" &&
    bodyObj &&
    typeof bodyObj === "object" &&
    (json.currentUpdatedAt || json.currentVersion)
  ) {
    const retryBody = { ...bodyObj };
    if (json.currentUpdatedAt && "expectedUpdatedAt" in retryBody) {
      retryBody.expectedUpdatedAt = json.currentUpdatedAt;
    }
    if (json.currentVersion && "expectedVersion" in retryBody) {
      retryBody.expectedVersion = json.currentVersion;
    }
    ({ resp, json } = await doFetch(retryBody));
  }

  if (!resp.ok) {
    const code = json?.code ? `[${json.code}] ` : "";
    const siteId = siteIdOfPath(pathStr);
    const detail =
      json?.currentUpdatedAt || json?.currentVersion
        ? ` (current: ${json.currentUpdatedAt || json.currentVersion})`
        : "";
    // `sendApiError` routes answer `{ error: { code, message } }`, the rest a string.
    const errorText = typeof json?.error === "object" ? json.error?.message : json?.error;
    const err = new Error(
      `${code}${errorText || `API ${resp.status}: ${resp.statusText}`}${detail}${upgradeHint(json, siteId)}`
    );
    err.status = resp.status;
    // The parsed answer, for callers that turn a structured refusal (a version conflict, lint issues) into guidance.
    err.body = json;
    err.siteId = siteId;
    throw err;
  }
  return json;
}

module.exports = { apiFetch, normalizeBaseUrl, pricingUrl, siteIdOfPath, upgradeHint };

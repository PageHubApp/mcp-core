const { AsyncLocalStorage } = require("async_hooks");

/**
 * Per-request context via AsyncLocalStorage.
 * Stores apiKey, apiBaseUrl and activeSite — no global mutation.
 */
const requestContext = new AsyncLocalStorage();

/**
 * Run a function with per-request MCP context.
 * @param {{ apiKey: string, apiBaseUrl: string, activeSite?: { id: string } }} ctx
 * @param {() => Promise<any>} fn
 */
function runWithContext(ctx, fn) {
  return requestContext.run(ctx, fn);
}

/** Get the current request context store (or empty object). */
function getContext() {
  return requestContext.getStore() || {};
}

/**
 * The file versions (content hashes) this context has seen: each file it read, and the version the server answered for
 * each file it wrote. An agent turn is one context, so a whole-file write later in the turn is checked against what the
 * turn itself last saw: its own writes move it forward, and a change by anyone else is still a conflict. Outside a
 * context (no store) nothing is remembered.
 */
const versionKey = (siteId, path) => `${siteId}\n${path}`;

function noteFileVersions(siteId, versions) {
  const store = requestContext.getStore();
  if (!store || !versions) return;
  store._fileVersions = store._fileVersions || new Map();
  for (const [path, version] of Object.entries(versions)) {
    if (version) store._fileVersions.set(versionKey(siteId, path), version);
    else store._fileVersions.delete(versionKey(siteId, path));
  }
}

/** The version of `path` this context last read or wrote; undefined when it has seen none. */
function seenFileVersion(siteId, path) {
  return getContext()._fileVersions?.get(versionKey(siteId, path));
}

module.exports = { runWithContext, getContext, noteFileVersions, seenFileVersion };

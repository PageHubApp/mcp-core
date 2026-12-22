/**
 * A site's split tests (A/B tests of a page): `list_split_tests`, `set_split_test` and `promote_split_test`. Wraps
 * `/api/v1/sites/:id/split-tests/*` (app repo: docs/features/split-tests.md).
 */
const { apiFetch, upgradeHint } = require("../core/api-fetch");
const { getContext } = require("../core/context");
const { getActiveTarget } = require("../helpers/target");
const { quoted } = require("../helpers/visitor-text");

const text = t => ({ content: [{ type: "text", text: t }] });
const apiUrl = (args, testId) => `/api/v1/sites/${encodeURIComponent(getActiveTarget(args).id)}/split-tests${testId ? `/${encodeURIComponent(testId)}` : ""}`;
const lines = list => list.filter(Boolean).join("\n");
const given = (args, keys) => Object.fromEntries(keys.filter(k => args[k] !== undefined).map(k => [k, args[k]]));

/** A refusal is an error code and a plain-English `message`; the message is what gets passed on. */
async function call(url, opts) {
  try {
    return await apiFetch(url, opts);
  } catch (err) {
    const b = err?.body || {};
    if (!b.message) throw err;
    throw Object.assign(new Error(`${b.message}${upgradeHint(b, err.siteId)}`), { status: err.status, body: b });
  }
}

const versionName = key => (key === "a" ? "The original" : `Version ${key.toUpperCase()}`);
const percent = rate => `${(rate * 100).toFixed(1)}%`;
const GOALS = { form: "a form sent", booking: "a booking", checkout: "a paid order", any: "a form sent, a booking or a paid order" };
const STATUSES = { draft: "not started", running: "running", paused: "paused", ended: "ended" };

function armLines(arm, test) {
  const notes = [
    arm.file ? `file ${arm.file}` : "its page is gone",
    arm.sameAsOriginal ? "still the same as the original" : "",
    arm.edited && test.status !== "ended" ? "has changes visitors don't see until publish_site" : "",
  ];
  const money = arm.revenue && test.currency ? `, ${arm.revenue} ${test.currency} (minor units)` : "";
  return lines([
    `  ${versionName(arm.key)} [${arm.key}] ${arm.weight}% of visitors | ${notes.filter(Boolean).join(", ")}`,
    test.status === "draft" ? "" : `    ${arm.visitors} visitors, ${arm.conversions} conversions (${percent(arm.rate)})${money}`,
    arm.previewUrl && test.status !== "ended" ? `    Preview: ${arm.previewUrl}` : "",
  ]);
}

function testText(t) {
  const goal = t.goal.formName ? `the form ${quoted(t.goal.formName)} sent` : GOALS[t.goal.kind] || t.goal.kind;
  return lines([
    `• ${quoted(t.name)} [testId: ${t.testId}] ${STATUSES[t.status] || t.status} on ${quoted(t.pageName)} ${t.url} [pageId: ${t.pageId}]`,
    `  Goal: ${goal}`,
    ...t.arms.map(a => armLines(a, t)),
    `  ${t.summary}`,
    t.problem ? `  ${t.status === "draft" ? "Before it can start" : "Visitors are not being split"}: ${t.problem.message}` : "",
  ]);
}

/** What to do after versions were made. */
function nextSteps(test, arms) {
  return lines([
    ...arms.map(a => `${versionName(a.key)} is a copy of the page in ${a.file}. Change it with read_site_file and edit_site_file.${a.previewUrl ? ` Preview: ${a.previewUrl}` : ""}`),
    `Then publish_site (ask the person first), and start the test: set_split_test({ testId: "${test.testId}", action: "start" }).`,
  ]);
}

const AFTER = {
  start: "Started. Visitors are being split now.",
  resume: "Resumed. Visitors are being split again.",
  pause: "Paused. Every visitor now sees the original.",
  end: "Ended. The original stays the page.",
};

async function removeTest(args) {
  if (getContext().client === "ai") throw new Error("Deleting a split test is not available in the chat. Nothing was changed. Tell the user to do this in the dashboard.");
  const { testId, keepVersions } = args;
  await call(`${apiUrl(args, testId)}${keepVersions === true ? "?versions=keep" : ""}`, { method: "DELETE" });
  return `Deleted. ${keepVersions === true ? "Its other versions stay as hidden pages." : "Its other versions were deleted with it."}`;
}

const FIELDS = ["name", "goal", "weights", "addVersion", "action"];

module.exports = {
  /** @param {object} args - { id?, testId? } */
  async list_split_tests(args = {}) {
    if (args.testId) {
      const { test, days } = await call(apiUrl(args, args.testId));
      const daily = days.map(d => `  ${d.day} ${d.arm}: ${d.visitors} visitors, ${d.conversions} conversions`);
      return text(lines([testText(test), daily.length ? "By day:" : "", ...daily]));
    }
    const { tests } = await call(apiUrl(args));
    return text(tests.length ? lines(tests.map(testText)) : "No split tests yet. set_split_test({ pageId }) makes one.");
  },

  /** @param {object} args - { id?, testId?, pageId?, name?, goal?, weights?, addVersion?, action?, keepVersions? } */
  async set_split_test(args = {}) {
    const { testId, pageId, action } = args;
    if (!testId) {
      if (!pageId) throw new Error("Pass pageId (from list_pages) to make a test, or testId to change one.");
      if (args.weights !== undefined || args.addVersion !== undefined || action !== undefined) throw new Error("Make the test first (pageId, name, goal), then change it with its testId. Nothing was changed.");
      const { test } = await call(apiUrl(args), { method: "POST", body: given(args, ["pageId", "name", "goal"]) });
      return text(lines(["Made a test. It has not started, so visitors see no change.", testText(test), nextSteps(test, test.arms.slice(1))]));
    }
    if (action === "delete") {
      if (Object.keys(given(args, FIELDS)).length > 1) throw new Error("Send action delete on its own. Nothing was changed.");
      return text(await removeTest(args));
    }
    const body = given(args, FIELDS);
    if (!Object.keys(body).length) throw new Error("Nothing to change: pass name, goal, weights, addVersion or action.");
    const { test } = await call(apiUrl(args, testId), { method: "PATCH", body });
    const done = test.status === "running" && test.problem ? "Saved, but visitors are not being split." : AFTER[action] || "Saved.";
    // Versions are lettered in order, so the new one is last.
    const added = args.addVersion === true ? test.arms.slice(-1) : [];
    return text(lines([done, testText(test), added.length ? nextSteps(test, added) : ""]));
  },

  /** @param {object} args - { id?, testId, arm, keepVersions?, replaceDraft? } */
  async promote_split_test(args = {}) {
    const { testId, arm } = args;
    if (!testId || !arm) throw new Error("testId and arm are required (from list_split_tests). Nothing was changed.");
    let test;
    try {
      ({ test } = await call(`${apiUrl(args, testId)}/promote`, { method: "POST", body: given(args, ["arm", "keepVersions", "replaceDraft"]) }));
    } catch (err) {
      if (err.body?.error !== "draft_changed") throw err;
      throw new Error(`${err.message} Nothing was changed. Ask the person. If they agree to lose those edits, call again with replaceDraft: true.`);
    }
    return text(lines([`Done. ${versionName(arm)} is the live page now, and the test has ended.`, testText(test)]));
  },
};

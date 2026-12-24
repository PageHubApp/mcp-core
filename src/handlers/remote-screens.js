/**
 * A site's custom screens (a layout of the owner's own over their lists, with buttons): `list_screens`, `get_screen`,
 * `set_screen`, `delete_screen` and `run_screen_action`. Wraps `/api/v1/sites/:id/screens*`, the routes the dashboard's
 * Screens use (app repo: docs/features/custom-screens.md).
 */
const { randomUUID } = require("node:crypto");

const { text, sitePath, refusalCall } = require("../helpers/reply");
const { runOutcome, stepLines, VISITOR_DATA } = require("../helpers/presses");
const { quoted } = require("../helpers/visitor-text");

const screensUrl = (args, key) => sitePath(args, `/screens${key ? `/${encodeURIComponent(key)}` : ""}`);
const SETTINGS = ["name", "lists", "actions", "source"];

const call = refusalCall({
  pauses: true,
  say(b) {
    if (b.errors) return `${Object.entries(b.errors).map(([k, m]) => `${k}: ${m}`).join(" ")} Nothing was done.`;
    const saved = b.error === "invalid_screen" || b.error === "too_slow";
    return `${b.field && saved ? `${b.field}: ` : ""}${b.message}${saved ? " Nothing was saved." : ""}`;
  },
});

const problemLines = problems => (problems.length ? `Needs fixing (set_screen):\n${problems.map(p => `• ${p.part} ${p.key}: ${p.message}`).join("\n")}` : "");
/** What the screen reads as now. Its rows are what visitors typed. */
const reads = outline => (outline ? `${VISITOR_DATA}\n\nIt reads now:\n${outline}` : "It shows nothing right now: say something for an empty list.");
const need = (args, tail = "") => {
  if (!args.screenKey) throw new Error(`screenKey is required (from list_screens).${tail}`);
};

module.exports = {
  /**
   * @param {object} args - { id? }
   */
  async list_screens(args = {}) {
    const { screens, allowance } = await call(screensUrl(args));
    return text(
      [
        screens.length ? `Custom screens, in menu order:\n${screens.map(s => `• screenKey ${s.key} ${quoted(s.name, 60)}`).join("\n")}` : "No custom screens yet.",
        allowance.limit === null ? "" : `The plan has room for ${allowance.limit}.`,
        'get_style_reference({ topic: "screens" }) says how to write one: read it before set_screen.',
      ].filter(Boolean).join("\n")
    );
  },

  /**
   * @param {object} args - { id?, screenKey }
   */
  async get_screen(args = {}) {
    need(args);
    const { screen, problems, outline } = await call(screensUrl(args, args.screenKey));
    const { name, lists, actions, source, undos } = screen;
    return text(
      [
        `Screen ${quoted(name, 60)} (screenKey ${screen.key}). Settings: ${JSON.stringify({ lists, actions })}`,
        `source:\n${source}`,
        undos ? `undo: true goes back to the copy before this one.` : "",
        problemLines(problems),
        reads(outline),
      ].filter(Boolean).join("\n\n")
    );
  },

  /**
   * @param {object} args - { id?, screenKey?, name?, lists?, actions?, source?, edits?, position?, undo?, duplicate? }
   */
  async set_screen(args = {}) {
    const body = Object.fromEntries([...SETTINGS, "edits", "position"].filter(k => args[k] !== undefined).map(k => [k, args[k]]));
    if (args.undo) body.undo = true;
    const saved = (did, { screen, problems, outline }) =>
      text([`${did} (screenKey ${screen.key} ${quoted(screen.name, 60)}).`, problemLines(problems), reads(outline)].filter(Boolean).join("\n\n"));

    if (args.duplicate) {
      need(args, " Nothing was changed.");
      if (Object.keys(body).length) throw new Error("duplicate goes on its own. Copy it, then change the copy by its new screenKey. Nothing was changed.");
      const { screen } = await call(`${screensUrl(args, args.screenKey)}/duplicate`, { method: "POST", body: {} });
      return text(`Copied. The copy is screenKey ${screen.key} ${quoted(screen.name, 60)}, last in the menu.`);
    }
    if (args.screenKey) {
      if (!Object.keys(body).length) throw new Error("Nothing to change: pass the settings to change, edits, position or undo.");
      return saved(args.undo ? "Went back to the copy before" : "Screen saved", await call(screensUrl(args, args.screenKey), { method: "PATCH", body }));
    }
    if (args.undo || args.edits) throw new Error("screenKey is required to change a screen (from list_screens). Nothing was changed.");
    if (!body.name || !body.source) throw new Error("A new screen needs a name and source. To change one, pass its screenKey. Nothing was changed.");
    const { screens } = await call(screensUrl(args));
    const same = screens.find(s => s.name.toLowerCase() === String(body.name).trim().toLowerCase());
    if (same) throw new Error(`There is already a screen called ${quoted(same.name, 60)}. To change it pass screenKey: "${same.key}". Nothing was changed.`);
    const { position, ...def } = body;
    const made = await call(screensUrl(args), { method: "POST", body: def });
    if (position !== undefined) await call(screensUrl(args, made.screen.key), { method: "PATCH", body: { position } });
    return saved("Screen added to the site's menu, under Screens", made);
  },

  /**
   * @param {object} args - { id?, screenKey }
   */
  async delete_screen(args = {}) {
    need(args, " Nothing was deleted.");
    await call(screensUrl(args, args.screenKey), { method: "DELETE" });
    return text(`Screen ${args.screenKey} deleted for the whole team. The contacts, deals and entries it showed are still there.`);
  },

  /**
   * @param {object} args - { id?, screenKey, action, row?, answers?, preview?, runId? }
   */
  async run_screen_action(args = {}) {
    need(args, " Nothing was done.");
    const url = `${screensUrl(args, args.screenKey)}/run`;
    const { action, row, answers } = args;
    if (args.preview) {
      const { preview } = await call(url, { method: "POST", body: { action, row, answers, preview: true } });
      return text([VISITOR_DATA, "", "Nothing was done. Pressing it would:", ...stepLines(preview.steps)].join("\n"));
    }
    const { run } = await call(url, { method: "POST", body: { action, row, answers, runId: args.runId || randomUUID() } });
    return runOutcome(run, "That press is still going. get_screen shows the rows once it ends.");
  },
};

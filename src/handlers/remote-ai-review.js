/**
 * `review_ai_edits`: the file edits PageHub's own AI has staged on a site, and the person's answer to them. Wraps
 * `/api/v1/sites/:id/ai-review`, what the editor's review panel uses (app repo: docs/features/html-first-ai-mcp.md).
 */
const { apiFetch } = require("../core/api-fetch");
const { getContext } = require("../core/context");
const { getActiveTarget } = require("../helpers/target");
const { lineDiff } = require("../helpers/line-diff");

const text = t => ({ content: [{ type: "text", text: t }] });
const MAX_CHARS = 14_000;

module.exports = {
  /**
   * @param {object} args - { id?, keep?, discard? }  each a list of paths, or ["all"]
   */
  async review_ai_edits(args = {}) {
    const siteId = getActiveTarget(args).id;
    const url = `/api/v1/sites/${encodeURIComponent(siteId)}/ai-review`;
    const { files = [] } = await apiFetch(url);
    const asked = [...(args.keep || []), ...(args.discard || [])];
    if (!files.length) return text(`No AI edits are waiting for review.${asked.length ? " Nothing was changed." : ""}`);

    if (!asked.length) {
      let out = `# ${files.length} file(s) edited by PageHub's AI, waiting for the user's yes. None of it is in the draft yet.\n`;
      for (const f of files) {
        const part = `\n## ${f.path} (${f.change})\n${lineDiff(f.before ?? "", f.after ?? "", { max: 60 })}\n`;
        if (out.length + part.length > MAX_CHARS) out += `\n## ${f.path} (${f.change}): too long to show here\n`;
        else out += part;
      }
      return text(`${out}\nThe user decides: review_ai_edits({ keep }) puts files in the draft, review_ai_edits({ discard }) drops them.`);
    }

    const all = files.map(f => f.path);
    const paths = list => (list?.includes("all") ? all : list || []);
    const [keep, discard] = [paths(args.keep), paths(args.discard)];
    const unknown = [...keep, ...discard].filter(p => !all.includes(p));
    if (unknown.length) throw new Error(`No waiting edit in ${unknown.join(", ")}. Waiting: ${all.join(", ")}. Nothing was changed.`);
    if (keep.some(p => discard.includes(p))) throw new Error("A file can't be both kept and discarded. Nothing was changed.");
    const bases = Object.fromEntries(files.filter(f => keep.includes(f.path)).map(f => [f.path, f.base]));
    try {
      const r = await apiFetch(url, { method: "POST", body: { keep, discard, bases } });
      if (r.kept?.length) getContext()._sourceFilesWritten = true;
      return text([r.kept?.length ? `Now in the draft: ${r.kept.join(", ")}. publish_site makes it live.` : "", r.discarded?.length ? `Dropped: ${r.discarded.join(", ")}.` : ""].filter(Boolean).join("\n"));
    } catch (err) {
      if (err?.body?.message) throw new Error(`${err.body.message} Nothing was changed.`);
      throw err;
    }
  },
};

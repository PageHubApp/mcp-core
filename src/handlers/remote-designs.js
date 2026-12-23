/**
 * `set_share_image`: designs the picture a site or page shows when its link is shared, and sets it. The design is the
 * one the dashboard's Social Image designer edits, so either can change what the other made (app repo:
 * utils/designs/shareImageDesign.ts). The server draws it.
 */
const { apiFetch } = require("../core/api-fetch");
const { getContext } = require("../core/context");
const { getActiveTarget } = require("../helpers/target");
const { liveSettingLine } = require("../helpers/publish-state");

const text = t => ({ content: [{ type: "text", text: t }] });
const DESIGN = ["template", "texts", "images", "background", "objects"];

module.exports = {
  /**
   * @param {object} args - { id?, pageId?, template?, texts?, images?, background?, objects? }
   */
  async set_share_image(args = {}) {
    const site = `/api/v1/sites/${encodeURIComponent(getActiveTarget(args).id)}`;
    const design = Object.fromEntries(DESIGN.filter(k => args[k] !== undefined).map(k => [k, args[k]]));
    const drawing = Object.keys(design).length > 0;
    if (!drawing || args.pageId) {
      const now = await apiFetch(`${site}/og-card?templates=1`);
      if (!drawing) {
        const templates = (now.templates || []).map(t => `• ${t.slug}: ${t.title}${t.tagline ? `. ${t.tagline}` : ""}`).join("\n");
        return text(`Templates:\n${templates}\n\nThe saved design (1200x630, last object on top):\n${now.scene ? JSON.stringify(now.scene) : "none yet"}`);
      }
      if (!now.feature?.perPage) throw new Error("This plan has one share image for the whole site, not one per page. Leave out pageId to set that one. Nothing was changed.");
    }
    const { url } = await apiFetch(`${site}/og-card`, { method: "PUT", body: { design, ...(args.pageId ? { pageId: args.pageId } : {}) } });
    if (args.pageId) {
      await apiFetch(`${site}/source-pages/${encodeURIComponent(args.pageId)}`, { method: "PATCH", body: { seo: { ogImage: url } } });
      getContext()._sourceFilesWritten = true;
      return text(`Share image set for page ${args.pageId}; publish_site makes it live.\nLook at it: ${url}`);
    }
    const saved = await apiFetch(site, { method: "PUT", body: { ogImage: url } });
    return text(`Share image set for the whole site. ${liveSettingLine(saved?.live)}\nLook at it: ${url}\nApps that already saw a link keep the old picture for a while.`);
  },
};

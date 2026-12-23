/**
 * The media library: `list_media`, `set_media`, `set_media_folder` and `delete_media`. Wraps `/api/v1/sites/:id/media*`,
 * what the dashboard's Media screen uses (app repo: docs/features/media-library-table.md). `upload_image` and
 * `upload_file` add to it.
 */
const { apiFetch } = require("../core/api-fetch");
const { getActiveTarget } = require("../helpers/target");

const PER_PAGE = 50;
const text = t => ({ content: [{ type: "text", text: t }] });
const mediaUrl = (siteId, tail = "") => `/api/v1/sites/${encodeURIComponent(siteId)}/media${tail}`;
const oneLine = s => String(s ?? "").replace(/\s+/g, " ").trim();

function kindOf(file) {
  const type = file.metadata?.contentType || "";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  if (type === "application/pdf") return "pdf";
  return type.startsWith("image/") || file.type === "cdn" || file.type === "svg" ? "image" : "other";
}

function sizeOf(bytes) {
  if (!bytes) return "";
  return bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileLine(file, folders, usage) {
  const m = file.metadata || {};
  const facts = [
    kindOf(file),
    m.width && m.height ? `${m.width}x${m.height}` : "",
    sizeOf(m.size),
    m.folderId ? `folder: ${folders.find(f => f.id === m.folderId)?.name ?? m.folderId}` : "",
    `alt: ${m.alt ? JSON.stringify(oneLine(m.alt)) : "none"}`,
    m.description ? `description: ${JSON.stringify(oneLine(m.description).slice(0, 160))}` : "",
    usage ? `used in ${usage[file.id]?.length ?? 0} place(s)` : "",
  ];
  return `• ${file.id}: ${oneLine(file.name || m.title) || "(no name)"} (${facts.filter(Boolean).join(", ")})`;
}

/** A folder by its id or its name; "" is the top level (null). */
function folderIdOf(folders, given) {
  if (given === "") return null;
  const name = String(given).trim().toLowerCase();
  const hit = folders.find(f => f.id === given) ?? folders.find(f => f.name.trim().toLowerCase() === name);
  if (!hit) throw new Error(`There is no folder "${given}". Folders: ${folders.map(f => f.name).join(", ") || "none yet; make one with set_media_folder"}. Nothing was changed.`);
  return hit.id;
}

module.exports = {
  /**
   * @param {object} args - { id?, query?, kind?, folder?, unused?, page? }
   */
  async list_media(args = {}) {
    const siteId = getActiveTarget(args).id;
    const [{ media = [], folders = [] }, used] = await Promise.all([apiFetch(mediaUrl(siteId)), apiFetch(mediaUrl(siteId, "?usage=1"))]);
    const usage = used.usage || {};
    const folderId = args.folder === undefined ? undefined : folderIdOf(folders, args.folder);
    const words = oneLine(args.query).toLowerCase().split(" ").filter(Boolean);
    const found = media.filter(f => {
      const m = f.metadata || {};
      const said = `${f.id} ${f.name || ""} ${m.title || ""} ${m.alt || ""} ${m.description || ""}`.toLowerCase();
      return (
        (!args.kind || kindOf(f) === args.kind) &&
        (folderId === undefined || (m.folderId || null) === folderId) &&
        (!args.unused || !usage[f.id]?.length) &&
        words.every(w => said.includes(w))
      );
    });
    const page = Math.max(1, Math.floor(Number(args.page) || 1));
    const shown = found.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const inFolder = id => media.filter(f => f.metadata?.folderId === id).length;
    return text(
      [
        `${found.length} of ${media.length} file(s)${found.length > PER_PAGE ? `, page ${page} of ${Math.ceil(found.length / PER_PAGE)}` : ""}`,
        `Folders: ${folders.map(f => `${f.name} [${f.id}] (${inFolder(f.id)})`).join(", ") || "none"}`,
        "",
        ...shown.map(f => fileLine(f, folders, usage)),
      ].join("\n")
    );
  },

  /**
   * One file's name, alt text, description or folder; or many files into one folder.
   * @param {object} args - { id?, mediaIds, name?, alt?, description?, folder? }
   */
  async set_media(args = {}) {
    const siteId = getActiveTarget(args).id;
    const ids = Array.isArray(args.mediaIds) ? args.mediaIds.map(String) : [];
    if (!ids.length) throw new Error("mediaIds is required (from list_media).");
    const words = ["name", "alt", "description"].filter(k => args[k] !== undefined);
    if (!words.length && args.folder === undefined) throw new Error("Nothing to change: pass name, alt, description or folder.");
    if (words.length && ids.length > 1) throw new Error(`${words.join(", ")} describes one file: pass one mediaId. Only folder takes several. Nothing was changed.`);

    const folderId = args.folder === undefined ? undefined : folderIdOf((await apiFetch(mediaUrl(siteId, "/folders"))).folders || [], args.folder);
    if (words.length) {
      const metadata = {
        ...(args.alt !== undefined ? { alt: args.alt || null } : {}),
        ...(args.description !== undefined ? { description: args.description || null } : {}),
        ...(folderId !== undefined ? { folderId } : {}),
      };
      const { media } = await apiFetch(mediaUrl(siteId, `/${encodeURIComponent(ids[0])}`), { method: "PATCH", body: { ...(args.name !== undefined ? { name: args.name } : {}), metadata } });
      return text(`Saved.\n${fileLine(media, [])}\nAlt text already written in a page's image_tag stays as it is there.`);
    }
    await apiFetch(mediaUrl(siteId), { method: "PATCH", body: { move: { ids, folderId } } });
    return text(`${ids.length} file(s) moved to ${folderId ? `the folder ${args.folder}` : "the top level"}. Their ids and addresses are unchanged.`);
  },

  /**
   * Make, rename or remove a folder. The route takes the whole list, so the others go back as they are.
   * @param {object} args - { id?, folder?, name?, remove? }
   */
  async set_media_folder(args = {}) {
    const siteId = getActiveTarget(args).id;
    const url = mediaUrl(siteId, "/folders");
    const { folders = [] } = await apiFetch(url);
    const existing = args.folder ? folderIdOf(folders, args.folder) : null;
    const name = oneLine(args.name);
    if (args.remove && !existing) throw new Error("Pass folder: the one to remove.");
    if (!args.remove && !name) throw new Error("name is required.");
    const others = folders.filter(f => f.id !== existing);
    if (!args.remove && others.some(f => f.name.trim().toLowerCase() === name.toLowerCase())) throw new Error(`There is already a folder called ${name}. Nothing was changed.`);
    const id = existing ?? `f_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const next = args.remove ? others : existing ? folders.map(f => (f.id === existing ? { ...f, name } : f)) : [...folders, { id, name }];
    await apiFetch(url, { method: "PUT", body: { folders: next.map((f, order) => ({ id: f.id, name: f.name, order })) } });
    if (args.remove) return text(`Folder removed. Its files are at the top level now; none were deleted.`);
    return text(`Folder ${name} [${id}] ${existing ? "renamed" : "made"}.`);
  },

  /**
   * @param {object} args - { id?, mediaId }
   */
  async delete_media(args = {}) {
    const siteId = getActiveTarget(args).id;
    if (!args.mediaId) throw new Error("mediaId is required (from list_media).");
    const r = await apiFetch(mediaUrl(siteId, `/${encodeURIComponent(args.mediaId)}`), { method: "DELETE" });
    if (r.deleted) {
      const backups = r.backupsUsingMedia ? ` ${r.backupsUsingMedia} backup(s) used it and restore without it.` : "";
      return text(`${args.mediaId} was deleted from the library and from storage.${backups} A page that still names it shows a gap: search_site_files for the id.`);
    }
    const why = { "used-by-other-site": "another site uses it", "uploader-not-on-site": "its uploader isn't on this site", "api-key-keeps-files": "this key can't delete stored files" }[r.reason];
    return text(`${args.mediaId} was taken out of the library.${why ? ` The stored file was kept: ${why}.` : ""}`);
  },
};

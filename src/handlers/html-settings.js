/**
 * `set_theme` / `set_integrations` / `set_favicon`: the theme is `theme.css` and the favicon is `site.json`
 * `favicon`, so both are written by the server (`PUT /api/v1/sites/:id/source-settings`) (app repo:
 * docs/features/html-first-ai-mcp.md, "Theme"). handlers/remote-theme.js and handlers/site-config.js register them.
 *
 * The server sets custom properties one by one and leaves every other line of theme.css alone, so a partial call
 * (only `palette`, only `fonts`) changes only that.
 */
const { apiFetch } = require("../core/api-fetch");
const { getContext } = require("../core/context");
const { getActiveTarget, getEditorUrl } = require("../helpers/target");
const { liveSettingLine } = require("../helpers/publish-state");
const { parseMaybeJson } = require("../helpers/index.js");
const { ensurePaletteOklch, validateContentColors } = require("../utils/color-utils");
const { familyNamesFromGoogleFontsUrl } = require("../lib/theme-fonts.js");

const text = t => ({ content: [{ type: "text", text: t }] });

const WEIGHTS = {
  "font-thin": "100",
  "font-extralight": "200",
  "font-light": "300",
  "font-normal": "400",
  "font-medium": "500",
  "font-semibold": "600",
  "font-bold": "700",
  "font-extrabold": "800",
  "font-black": "900",
};

/** Not set_theme arguments, and what to do instead. */
const REFUSED = {
  animations: "Site animations are CSS: add the @keyframes and the class to theme.css with edit_site_file.",
  removeAnimations: "Site animations are CSS: remove the @keyframes from theme.css with edit_site_file.",
  jsonLd: "JSON-LD is markup: put the <script type=\"application/ld+json\"> in the page file (or site.json inject for every page) with edit_site_file.",
};

async function put(siteId, body) {
  try {
    const res = await apiFetch(`/api/v1/sites/${encodeURIComponent(siteId)}/source-settings`, { method: "PUT", body });
    getContext()._sourceFilesWritten = true;
    return res;
  } catch (err) {
    const b = err?.body || {};
    if (b.error === "maintenance") {
      throw new Error(`PageHub is in maintenance, so edits are paused: ${b.message || "try again later"}. Nothing was saved; tell the user and stop.`);
    }
    if (b.error === "lint") {
      const issues = (b.issues || []).slice(0, 5).map(i => `  - [${i.rule}] ${i.message}`).join("\n");
      throw new Error(`${b.path || "The file"} was NOT saved:\n${issues}`);
    }
    if (b.message) throw new Error(b.message);
    throw err;
  }
}

/** Typography tokens from the fonts argument and any legacy scalar keys on the styleGuide (which are consumed). */
function typographyFrom(fonts, styleGuide) {
  let names = [];
  if (fonts?.families?.length) names = fonts.families.map(f => String(f).split(":")[0].trim().replace(/\+/g, " "));
  else if (fonts?.url) names = familyNamesFromGoogleFontsUrl(fonts.url);
  const patch = { Heading: {}, Body: {} };
  // Preset convention: fonts[0] is the body, fonts[1] the heading; one font does both.
  if (names.length === 1) patch.Heading.fontFamily = patch.Body.fontFamily = names[0];
  else if (names.length >= 2) {
    patch.Body.fontFamily = names[0];
    patch.Heading.fontFamily = names[1];
  }
  if (styleGuide) {
    if (styleGuide.headingFontFamily) patch.Heading.fontFamily = styleGuide.headingFontFamily;
    if (styleGuide.bodyFontFamily) patch.Body.fontFamily = styleGuide.bodyFontFamily;
    if (styleGuide.headingFont) patch.Heading.fontWeight = WEIGHTS[styleGuide.headingFont] || String(styleGuide.headingFont);
    if (styleGuide.bodyFont) patch.Body.fontWeight = WEIGHTS[styleGuide.bodyFont] || String(styleGuide.bodyFont);
    for (const k of ["headingFontFamily", "bodyFontFamily", "headingFont", "bodyFont"]) delete styleGuide[k];
  }
  return Object.entries(patch)
    .filter(([, fields]) => Object.keys(fields).length)
    .map(([name, fields]) => ({ name, ...fields }));
}

/**
 * The type scale: `typography` tokens ({ name, fontSize, lineHeight, letterSpacing, fontWeight, fontFamily,
 * textTransform }) merge over the Heading / Body tokens the fonts produced, by name, so `fonts` and a Heading
 * `fontSize` can arrive in one call. Each token's fields become `--<name>-font-size` etc. in theme.css.
 */
function mergeTypography(fromFonts, given) {
  if (given === undefined || given === null) return fromFonts;
  if (!Array.isArray(given)) throw new Error('typography must be a list of tokens: [{ name: "Heading", fontSize: "3rem", lineHeight: "1.1" }].');
  const byName = new Map(fromFonts.map(t => [String(t.name).toLowerCase(), { ...t }]));
  for (const token of given) {
    if (!token || typeof token.name !== "string") throw new Error('Every typography token needs a name, like "Heading", "Body" or "Display".');
    const key = token.name.toLowerCase();
    byName.set(key, { ...(byName.get(key) || {}), ...token });
  }
  return [...byName.values()];
}

/** The preset's palette with the given colours over it, by name. A new surface colour drops the preset's text colour for it, which is worked out again on save. */
function mergePalette(base, given) {
  if (!given?.length) return base;
  const key = p => String(p?.name || "").toLowerCase();
  const named = new Set(given.map(key));
  const surface = k => (k === "base content" ? "base 100" : k.replace(/ content$/, ""));
  return [...(base || []).filter(p => !named.has(key(p)) && !named.has(surface(key(p)))), ...given];
}

/** The preset's style tokens with the given ones over them. Fonts named in `fonts` win over the preset's families. */
function mergeStyleGuide(base, given, fonts) {
  const { headingFontFamily, bodyFontFamily, ...rest } = base || {};
  return { ...(fonts ? rest : base), ...given };
}

async function presetFor(slug) {
  const data = await apiFetch(`/api/v1/presets/${encodeURIComponent(slug)}`);
  if (!data.preset) throw new Error(`Preset "${slug}" not found. Use list_presets to see all available preset slugs.`);
  return data.preset;
}

/** Each `set_integrations` argument and the provider field it sets (the app's utils/integrationProviders.ts). */
const INTEGRATION_ARGS = {
  googleAnalytics: ["googleAnalytics", "measurementId"],
  googleTagManager: ["googleTagManager", "containerId"],
  googleSearchConsole: ["googleSearchConsole", "verificationCode"],
  metaPixel: ["metaPixel", "pixelId"],
  googleAds: ["googleAds", "conversionId"],
  tiktokPixel: ["tiktokPixel", "pixelId"],
  linkedinInsight: ["linkedinInsight", "partnerId"],
  pinterestTag: ["pinterestTag", "tagId"],
  microsoftClarity: ["microsoftClarity", "projectId"],
  hotjar: ["hotjar", "siteId"],
  plausible: ["plausible", "scriptId"],
  plausibleHost: ["plausible", "host"],
  fathom: ["fathom", "siteId"],
  umami: ["umami", "websiteId"],
  umamiHost: ["umami", "host"],
  crisp: ["crisp", "websiteId"],
  tidio: ["tidio", "publicKey"],
  tawk: ["tawk", "widgetId"],
  intercom: ["intercom", "appId"],
  intercomRegion: ["intercom", "region"],
  hubspotChat: ["hubspotChat", "hubId"],
};

module.exports = {
  async setTheme(args) {
    const siteId = getActiveTarget(args).id;
    const refused = Object.keys(REFUSED).filter(k => args[k] !== undefined && args[k] !== null);
    if (refused.length) throw new Error(`${refused.map(k => `${k}: ${REFUSED[k]}`).join("\n")}\nNothing was changed.`);

    let palette = parseMaybeJson(args.palette);
    let darkPalette = parseMaybeJson(args.darkPalette);
    let styleGuide = parseMaybeJson(args.styleGuide);
    let fonts = parseMaybeJson(args.fonts);
    let preset = null;
    if (args.preset) {
      preset = await presetFor(args.preset);
      palette = mergePalette(preset.palette, palette);
      darkPalette = darkPalette || preset.darkPalette;
      styleGuide = mergeStyleGuide(preset.styleGuide, styleGuide, fonts);
      fonts = fonts || preset.fonts;
    }
    styleGuide = styleGuide ? { ...styleGuide } : undefined;

    // A preset that sets no link colours ties them to the palette.
    if (preset && palette?.length && preset.styleGuide && preset.styleGuide.linkColor == null) {
      const byName = n => palette.find(p => String(p.name || "").toLowerCase() === n);
      const link = (byName("accent") || byName("primary"))?.color;
      if (link) styleGuide = { ...styleGuide, linkColor: link, ...(preset.styleGuide.linkHoverColor == null ? { linkHoverColor: link } : {}) };
    }

    const typography = mergeTypography(typographyFrom(fonts, styleGuide), parseMaybeJson(args.typography));
    const breakpoints = parseMaybeJson(args.breakpoints);
    const theme = {
      ...(palette ? { palette: ensurePaletteOklch(palette) } : {}),
      ...(darkPalette ? { darkPalette: ensurePaletteOklch(darkPalette), darkModeEnabled: true } : {}),
      ...(styleGuide && Object.keys(styleGuide).length ? { styleGuide } : {}),
      ...(typography.length ? { typography } : {}),
      ...(breakpoints && typeof breakpoints === "object" && Object.keys(breakpoints).length ? { breakpoints } : {}),
      ...(typeof args.daisyui === "boolean" ? { daisyui: args.daisyui } : {}),
    };
    if (!Object.keys(theme).length) {
      throw new Error("Nothing to change: pass a preset, palette, darkPalette, styleGuide, fonts, typography, breakpoints or daisyui.");
    }

    const res = await put(siteId, { theme });
    const warnings = [...validateContentColors(theme.palette || []), ...validateContentColors(theme.darkPalette || []).map(w => `dark: ${w}`)];
    const names = (res.theme?.set || []).join(", ");
    return text(
      `Theme updated${preset ? ` (preset: ${args.preset})` : ""} in theme.css: ${names || "no change"}.\nSaved to the draft; publish_site makes it live.\nEditor: ${getEditorUrl(siteId)}` +
        (warnings.length ? `\n\nText color warnings:\n${warnings.map(w => `  - ${w}`).join("\n")}` : "")
    );
  },

  /** Integration ids merge over the site's `SiteIntegrations` row (the Settings sheet's home for them); a published site goes live at once. */
  async setIntegrations(args) {
    const siteId = getActiveTarget(args).id;
    const integrations = {};
    for (const [arg, [provider, field]] of Object.entries(INTEGRATION_ARGS)) {
      if (args[arg]) (integrations[provider] ??= {})[field] = args[arg];
    }
    const privacy = parseMaybeJson(args.privacy) || {};
    const hasIntegrations = Object.keys(integrations).length > 0;
    const hasPrivacy = Object.keys(privacy).length > 0;
    if (!hasIntegrations && !hasPrivacy) {
      throw new Error(`Nothing to change: pass privacy or one of ${Object.keys(INTEGRATION_ARGS).join(", ")}.`);
    }
    const privacyRes = hasPrivacy ? await apiFetch(`/api/v1/sites/${encodeURIComponent(siteId)}/privacy`, { method: "PUT", body: privacy }) : null;
    const res = hasIntegrations ? await put(siteId, { integrations }) : privacyRes;
    return text(
      `${hasIntegrations ? "Integrations" : "Privacy settings"} updated: ${[...Object.keys(integrations), ...Object.keys(privacy)].join(", ")}.\n` +
        // With both, the integrations release is the later one and reads the privacy model too, so its answer covers both.
        liveSettingLine(res.live) +
        `\nEditor: ${getEditorUrl(siteId)}`
    );
  },

  async setFavicon(args) {
    const target = getActiveTarget(args);
    if (args.filePath) {
      throw new Error("filePath is only available in the local PageHub MCP server (stdio). In the hosted agent, pass imageUrl, mediaId, or dataBase64 instead.");
    }
    const siteId = target.id;
    if (args.clear) {
      await put(siteId, { favicon: null });
      return text(`Favicon cleared.\nEditor: ${getEditorUrl(siteId)}`);
    }
    if (args.design) {
      const extra = ["mediaId", "imageUrl", "dataBase64", "svgContent"].find(k => args[k]);
      if (extra) throw new Error(`Pass design or ${extra}, not both. An image inside the design is design.imageId.`);
      const { scene, renderedMediaId } = await apiFetch(`/api/v1/sites/${encodeURIComponent(siteId)}/favicon-design`, { method: "PUT", body: { design: args.design } });
      await put(siteId, { favicon: { href: renderedMediaId, type: "cdn" } });
      return text(`Favicon drawn and set in site.json (mediaId ${renderedMediaId}); publish_site makes it live.\nThe design now: ${JSON.stringify(scene)}\nA later call changes only the design fields it passes.\nEditor: ${getEditorUrl(siteId)}`);
    }
    const provided = ["mediaId", "imageUrl", "dataBase64", "svgContent"].filter(k => args[k]);
    if (provided.length === 0) {
      throw new Error("A favicon source is required. Provide one of: filePath (local file — easiest), mediaId, imageUrl, dataBase64, svgContent, design (letters or an image on a color) — or `clear: true`. Do NOT invent SVG markup.");
    }
    if (provided.length > 1) throw new Error(`Provide only one source; got: ${provided.join(", ")}.`);

    let favicon;
    let summary;
    if (args.svgContent) {
      const svg = String(args.svgContent).trim();
      if (!svg.startsWith("<svg") && !svg.startsWith("<?xml")) throw new Error("svgContent must be raw SVG markup starting with <svg or <?xml.");
      favicon = { content: svg, type: "image/svg+xml" };
      summary = "inline SVG";
    } else if (args.mediaId) {
      favicon = { href: String(args.mediaId), type: "cdn" };
      summary = `mediaId ${args.mediaId}`;
    } else {
      const data = await apiFetch(`/api/v1/sites/${encodeURIComponent(siteId)}/media`, {
        method: "POST",
        body: {
          ...(args.imageUrl ? { imageUrl: args.imageUrl } : {}),
          ...(args.dataBase64 ? { dataBase64: args.dataBase64 } : {}),
          ...(args.mimeType ? { mimeType: args.mimeType } : {}),
          filename: args.filename || "favicon",
        },
      });
      favicon = { href: data.mediaId, type: "cdn" };
      summary = `uploaded mediaId ${data.mediaId} (${data.url})`;
    }
    await put(siteId, { favicon });
    return text(`Favicon set in site.json: ${summary}.\nEditor: ${getEditorUrl(siteId)}`);
  },
};

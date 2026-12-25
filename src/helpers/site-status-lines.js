/**
 * The status lines select_site / update_site print for a `/api/v1/sites/[id]`
 * payload — one per site-level setting, each naming the update_site field
 * that changes it — the "Styling:" line select_site and list_site_files print, and the
 * build brief select_site leads with for a site that hasn't been built yet.
 */

/** Status lines for a `/api/v1/sites/[id]` payload's `crawlPolicy` mode + `blockAi`. */
function crawlLines(data) {
  return (
    `Search indexing: ${data?.crawlPolicy?.mode || "public"} (update_site crawlMode)\n` +
    `AI training crawlers: ${data?.crawlPolicy?.blockAi ? "blocked" : "allowed"} (update_site blockAiCrawlers)\n` +
    `Agents: Markdown copies ${data?.agentAccess?.markdown === false ? "off" : "on"}, form tools ${data?.agentAccess?.formTools === false ? "off" : "on"}, shop tools ${data?.agentAccess?.commerce === false ? "off" : "on"} (update_site agentMarkdown / agentFormTools / agentCommerce)`
  );
}

/** The status lines for a `/api/v1/sites/[id]` payload's site-wide `ogImage` and `ogVideo`. */
function siteOgImageLine(data) {
  return (
    `Site share image: ${data?.ogImage || "(unset — pages without their own og:image get the generated card)"}\n` +
    `Site animated preview: ${data?.ogVideo || "(unset — no og:video)"} (update_site ogVideo)`
  );
}

/** One status line for a `/api/v1/sites/[id]` payload's `timezone`. */
function timezoneLine(data) {
  return `Timezone: ${data?.timezone || "(unset — bookings, automations, texts and newsletters use America/New_York; Liquid dates, {{ year }}, notification emails, views and the pipeline use UTC. Ask the owner for theirs and set it)"} (update_site timezone)`;
}

/** One status line for a `/api/v1/sites/[id]` payload's `language`. */
function languageLine(data) {
  return `Language: ${data?.language || "(unset — pages declare en)"} (update_site language)`;
}

/** One status line for a `/api/v1/sites/[id]` payload's `mountOrigin`. */
function mountOriginLine(data) {
  return `Mount origin: ${data?.mountOrigin || "(unset — served on its own PageHub host)"} (update_site mountOrigin)`;
}

/**
 * The mount key line. Only an update_site that issued a key prints its value
 * (the PUT returns it once); otherwise it says whether one is set.
 */
function mountKeyLine(data, issued) {
  if (issued && data?.mountKey) {
    return (
      `Mount key: ${data.mountKey}\n` +
      `Set it as PAGEHUB_MOUNT_KEY in the host app's environment (then redeploy it) so PageHub sees each visitor's real IP.`
    );
  }
  if (!data?.mountOrigin) return null;
  return `Mount key: ${data?.mountKey ? "set" : "(none)"} (update_site rotateMountKey: true issues a new one)`;
}

/** What each `styling` mode (the app's `siteStyleMode`, read from theme.css) means for the markup an agent writes. */
const STYLING_NOTES = {
  "tailwind-daisy": "Tailwind + DaisyUI: the get_style_reference rules apply as written (palette and spatial tokens, btn, card)",
  tailwind:
    "Tailwind, DaisyUI off: btn, card, badge, hero, navbar… have no CSS here; build them from utilities and palette tokens (set_theme daisyui turns it on)",
  "own-css":
    "the site's own CSS (imported): reuse the classes theme.css and its <style>s define; Tailwind compiles only classes that CSS doesn't define; palette tokens and DaisyUI aren't its design system",
};

/** The "Styling:" line for a payload's `styling`, or null when the server didn't send one. */
function stylingLine(data) {
  const mode = data?.styling;
  if (!mode) return null;
  return `Styling: ${mode} (${STYLING_NOTES[mode] || "see theme.css"})`;
}

/**
 * What the site is for and, for one never built (`blank`: every page still the starter PageHub made), the next step. An
 * agent connected without the starter prompt otherwise sees only an empty page and the owner's thin words, and stops
 * at a question the owner, who left the chat to wait, never answers.
 */
function buildBriefLines(data) {
  const notes = data?.designNotes ? `Site notes (what it's for): ${JSON.stringify(data.designNotes)}` : null;
  if (!data?.blank) return notes;
  const next = data.designNotes
    ? `The owner made it for you to build. Build a first version now from the notes above, in the draft (nothing goes live): ` +
      `get_style_reference({ topic: "design" }), then write the home page and the pages the business needs. ` +
      `For a fact you don't have (name, prices, photos), write a clear stand-in and mark its element data-placeholder (the owner is warned before publishing a page that still has one). ` +
      `Then share the preview link and ask the owner what to change. Don't stop to ask questions before a first version exists.`
    : `Nothing says what the business is yet. Ask the owner what it is and what it sells, in one short question, then build a first version.`;
  return [notes, `Not built yet: every page is still the starter PageHub made. ${next}`].filter(Boolean).join("\n");
}

/** The note read_site_file adds under a page file with nothing between its header and footer. */
const BLANK_PAGE_NOTE =
  "This page is empty between its header and footer: nothing has been built on it yet. Write its sections here (select_site shows what the site is for).";

module.exports = {
  buildBriefLines,
  BLANK_PAGE_NOTE,
  stylingLine,
  crawlLines,
  siteOgImageLine,
  timezoneLine,
  languageLine,
  mountOriginLine,
  mountKeyLine,
};

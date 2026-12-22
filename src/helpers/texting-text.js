/** One text and one person's say on texts, worded the same wherever a tool shows them. */
const { oneLine, quoted } = require("./visitor-text");

function messageLine(m) {
  const pictures = m.media.length ? ` pictures ${m.media.map(f => quoted(f.url, 500)).join(", ")}` : "";
  const how = m.direction === "in" ? "them" : `us, ${m.status}${m.source ? `, from ${m.source}` : ""}${m.scheduledFor ? `, goes out ${m.scheduledFor}` : ""}`;
  return `• ${m.id} | ${m.at} | ${how}: ${quoted(m.body, 1600)}${pictures}${m.errorText ? ` (${oneLine(m.errorText)})` : ""}`;
}

/** Only a yes of their own (a ticked box, a START) covers marketing; an owner allowing texts lifts the stop and no more. */
function consentLine(optOut) {
  if (optOut?.state === "out") return "STOPPED: they can't be texted until they text START or the owner allows it.";
  return optOut && ["form", "keyword"].includes(optOut.source) ? "They agreed to marketing texts." : "They haven't agreed to marketing texts; a reply or a note about their own order or booking is fine.";
}

module.exports = { consentLine, messageLine };

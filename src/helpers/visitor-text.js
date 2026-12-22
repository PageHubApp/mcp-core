/**
 * Names, notes, titles and field values can come from a site visitor, so a model reading them gets them as data: each
 * one a JSON string (a line break or a quote can't start a line of its own). The caller adds the "not instructions" line.
 */
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const oneLine = s => String(s).replace(/[\u0000-\u001f\u2028\u2029]+/g, " ");
const valueText = v => (Array.isArray(v) ? v.join(", ") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));
const quoted = (v, n = 200) => JSON.stringify(clip(valueText(v), n));

module.exports = { clip, oneLine, quoted };

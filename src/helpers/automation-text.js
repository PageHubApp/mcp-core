/** One line per run of an automation, for the automation tools and a contact's own list. Names are visitor text, so they are quoted. */
const { quoted } = require("./visitor-text");

const runBits = r => [
  r.test ? "test" : "",
  r.endReason ? `${r.status} (${r.endReason})` : r.status,
  r.stepId ? `at step ${r.stepId}` : "",
  r.nextAt ? `goes on ${r.nextAt}` : "",
  `started ${r.startedAt}`,
];
const line = bits => bits.filter(Boolean).join(" | ");
const whoIn = r =>
  r.contact ? `contactId ${r.contact.id} ${quoted(r.contact.name || r.contact.email || r.contact.phone || "(no name)", 100)}` : r.list ? "a list sent to the owner" : "sample or deleted contact";

const runLine = r => line([`• runId ${r.id}`, whoIn(r), ...runBits(r)]);
const contactRunLine = r => line([`  ${quoted(r.automationName, 80)} [automationId: ${r.automationId}, runId: ${r.id}]`, ...runBits(r)]);

module.exports = { contactRunLine, runLine };

/**
 * The `automations` topic of `get_style_reference`: the shapes `create_automation` and `update_automation` take.
 * mcp-core can't import the app, so the lists are written out here; the app's
 * utils/automations/mcpReference.test.ts fails when they differ from its registries.
 */

/** Every trigger: its label, an example config holding every key, and what to know about it. */
const AUTOMATION_TRIGGERS = {
  form_sent: { label: "A form is sent", config: { forms: ["Quote request"] }, note: "Form names; `[]` = any form." },
  tag_added: { label: "A tag is added", config: { tag: "New lead" }, note: "Ignores case." },
  stage_changed: {
    label: "A deal changes stage",
    config: { pipelineKey: "sales", toStageKeys: ["booked"], fromStageKeys: [] },
    note: "Keys from `list_pipeline`; `[]` = any stage. A new deal counts, unless `fromStageKeys` is set.",
  },
  order_paid: { label: "An order is paid", config: { minTotal: 0 }, note: "`minTotal` is in minor units (cents); 0 = any order." },
  booking_made: {
    label: "A stay is booked",
    config: { rowIds: [] },
    note: "Collection row ids of the homes (`list_collection_rows`); `[]` = any.",
  },
  date_field: {
    label: "A date is near",
    config: { field: "booking.check_in", offsetDays: -1, atLocalTime: "10:00", ifPast: "skip" },
    note: "`field`: `booking.check_in`, `booking.check_out`, `last_order` or `contact.fields.<key>` (a date field). `offsetDays` -365 to 365, negative = before. `atLocalTime` is site time. `ifPast`: `skip` or `now`.",
  },
  appointment_booked: {
    label: "An appointment is booked",
    config: { serviceIds: [], staffIds: [] },
    note: "`serviceIds` and `staffIds` from `get_appointment_setup`; `[]` = any. One that needs the owner's yes counts once they say yes.",
  },
  appointment_time: {
    label: "Before or after an appointment",
    config: { serviceIds: [], staffIds: [], side: "before", amount: 1, unit: "days" },
    note: "`side`: `before` it starts or `after` it ends. `unit`: `minutes`, `hours` or `days`, up to 60 days. Moves when the appointment moves and ends when it is canceled. Not sent when the time has already passed.",
  },
  appointment_completed: { label: "An appointment is done", config: { serviceIds: [], staffIds: [] }, note: "Marked done, or about an hour after it ends." },
  appointment_no_show: { label: "Someone doesn't show up", config: { serviceIds: [], staffIds: [] }, note: "Only when the owner marks it." },
  appointment_canceled: { label: "An appointment is canceled", config: { serviceIds: [], staffIds: [] }, note: "By the customer or the owner, or a request turned down." },
  text_received: {
    label: "A text comes in",
    config: { keywords: ["quote", "price"] },
    note: "Starts when the text has any of these words or phrases, ignoring case; `[]` = any text. At most 20. STOP, START and HELP never start it, and neither does someone this automation texted in the last hour. Needs texting set up (`get_sms`).",
  },
  call_missed: {
    label: "Misses a call",
    config: { labels: ["Google Ads"] },
    note: "A call to a tracking number that nobody answered, voicemail or not. `labels` are tracking number names (`get_calls_setup`), ignoring case; `[]` = any.",
  },
  email_opted_in: { label: "Joins your email list", config: {}, note: "They confirmed a newsletter sign-up, or ticked the box when signing in or paying. Not people who joined before it was on." },
  app_event: {
    label: "Something happens in your app",
    config: { event: "signed_up", where: { key: "plan", value: "pro" } },
    note: "The event's name as the owner's app sends it (`record_app_event`, or `POST /api/v1/sites/:id/events`). `where: null` = any; otherwise a value in its `data`. Each `data` value is `{{trigger.<key>}}`.",
  },
  schedule: {
    label: "On a schedule",
    config: { repeat: "week", weekdays: [1], dayOfMonth: 1, atLocalTime: "09:00", runFor: "list", who: { tag: "", unanswered: true, quietDays: null, appointmentDays: null, pipelineKey: "", stageKeys: [] }, evenIfNone: false },
    note: "`repeat`: `day`, `week` (on `weekdays`, 0 = Sunday) or `month` (on `dayOfMonth`; a shorter month uses its last day), at `atLocalTime` site time. `who` is everyone, narrowed by each part that is set: `tag`, `unanswered` (they wrote last), `quietDays` without contact, `appointmentDays` (confirmed one within that many days, 1 = today), `pipelineKey` with `stageKeys`. `runFor`: `list` runs once for the owner, who gets `{{trigger.list}}` and `{{trigger.count}}` in a `notify_owner` step (the only step it takes, besides `end`), and nothing when nobody matches unless `evenIfNone`; `each` takes every matching contact through the steps. With `each`, `reentry` `once` means once ever per person; `after_finish` (the default here) means every time.",
  },
  manual: { label: "You add someone", config: {}, note: "Nothing starts it; use `enroll_contacts`." },
};

/** Every step type. `configs` holds one example per shape the step takes. */
const AUTOMATION_STEPS = {
  send_email: {
    label: "Send an email",
    configs: [{ subject: "Thanks, {{contact.first_name}}", body: "We got your message.", kind: "follow_up" }],
    note: "`body` is plain text: blank lines make paragraphs, Markdown is not rendered. `kind`: `follow_up` (about something they just did) or `marketing` (only people who agreed to marketing). Needs a paid plan and the owner's own email sender. Always carries an unsubscribe link.",
  },
  send_text: {
    label: "Send a text",
    configs: [{ body: "Hi {{contact.first_name}}, it's {{company.name}}. Want to book a time?", kind: "follow_up" }],
    note: "From the owner's own number; their provider bills each one. Up to 480 characters, best under 160. `kind`: `follow_up` (about something they just did) or `marketing` (only people who agreed to marketing texts). Waits out quiet hours; skips anyone who replied STOP. A test goes to the tester's own verified phone, or is skipped. Needs texting set up (`get_sms`).",
  },
  notify_owner: { label: "Notify me", configs: [{ title: "New lead: {{contact.name}}", body: "Call {{contact.phone}}." }], note: "Emails the site's owners." },
  add_tag: { label: "Add a tag", configs: [{ tag: "New lead" }] },
  remove_tag: { label: "Remove a tag", configs: [{ tag: "New lead" }] },
  move_stage: {
    label: "Move in the pipeline",
    configs: [{ pipelineKey: "sales", stageKey: "contacted" }],
    note: "Moves their open deal, or adds one.",
  },
  wait: {
    label: "Wait",
    configs: [
      { mode: "duration", amount: 2, unit: "days" },
      { mode: "until_time", atLocalTime: "09:00", weekdays: [1, 2, 3, 4, 5] },
      { mode: "until_event", amount: 3, unit: "days", event: "tag.added", match: { tag: "Replied" } },
    ],
    note: "`unit`: `minutes`, `hours` or `days`. `weekdays` 0 = Sunday, `[]` = any day. `until_event` waits at most that long and has `yes` (it happened) and `no` (time ran out) step lists.",
  },
  if: {
    label: "Check something",
    configs: [{ join: "all", conditions: [{ field: "contact.tags", op: "lacks_tag", value: "Replied" }] }],
    note: "Has `yes` and `no` step lists. `join`: `all` or `any`. Up to 10 conditions.",
  },
  end: { label: "End here", configs: [{}] },
  webhook: { label: "Send to a web address", configs: [{ url: "https://example.com/hook" }], note: "Posts the contact's details, signed. https only." },
};

const CONDITION_OPS = ["is", "is_not", "contains", "exists", "missing", "has_tag", "lacks_tag", "gt", "lt", "before", "after"];
const CONDITION_FIELDS = ["contact.email", "contact.phone", "contact.tags", "contact.appointment", "contact.fields.<key>", "deal.<pipelineKey>", "deal.fields.<key>", "trigger.<key>"];

/** Events a goal or an `until_event` wait can be for, and the key of `match` that narrows one. */
const AUTOMATION_EVENTS = {
  "form.submitted": "formName",
  "chat.lead_saved": null,
  "email.received": null,
  "sms.received": null,
  "sms.opted_out": null,
  "call.completed": null,
  "call.missed": null,
  "booking.made": null,
  "appointment.booked": null,
  "appointment.completed": null,
  "appointment.no_show": null,
  "appointment.canceled": null,
  "order.paid": null,
  "deal.stage_changed": "stageKey",
  "deal.won": null,
  "deal.lost": null,
  "tag.added": "tag",
  "tag.removed": "tag",
  "membership.granted": null,
  "membership.ended": null,
  "app.event": "event",
};

const APPOINTMENT_FIELDS = ["service", "staff", "when", "date", "time", "place", "manage_url", "calendar_url"].map(k => `trigger.${k}`);

const MERGE_FIELDS = {
  always: ["contact.first_name", "contact.name", "contact.email", "contact.phone", "company.name", "company.phone", "site.url"],
  form_sent: ["trigger.form_name", "trigger.page_path"],
  tag_added: ["trigger.tag"],
  stage_changed: ["trigger.from_stage", "trigger.to_stage"],
  order_paid: ["trigger.order_total", "trigger.order_items"],
  booking_made: ["trigger.check_in", "trigger.check_out", "trigger.item_name"],
  date_field: ["trigger.date", "trigger.item_name"],
  appointment_booked: APPOINTMENT_FIELDS,
  appointment_time: APPOINTMENT_FIELDS,
  appointment_completed: APPOINTMENT_FIELDS,
  appointment_no_show: APPOINTMENT_FIELDS,
  appointment_canceled: APPOINTMENT_FIELDS,
  text_received: ["trigger.text"],
  call_missed: ["trigger.call_label", "trigger.voicemail"],
  email_opted_in: [],
  app_event: ["trigger.event"],
  schedule: ["trigger.count", "trigger.list", "trigger.date"],
  manual: [],
};

const REENTRY = {
  once: "a contact goes through it once, ever",
  after_finish: "again after their last run ends",
  restart: "a new start replaces the run in progress",
};

const AUTOMATION_LIMITS = { steps: 50, branchDepth: 3, goals: 8 };

const AUTOMATION_EXAMPLE = {
  name: "Follow up new leads",
  trigger: { type: "form_sent", config: { forms: [] } },
  steps: [
    { id: "tag", type: "add_tag", config: { tag: "New lead" } },
    { id: "tell", type: "notify_owner", config: { title: "New lead: {{contact.name}}", body: "They sent {{trigger.form_name}}." } },
    {
      id: "thanks",
      type: "send_email",
      config: { subject: "We got your message", body: "Hi {{contact.first_name}},\n\nThanks for reaching out to {{company.name}}. We'll be in touch soon.", kind: "follow_up" },
    },
    { id: "wait", type: "wait", config: { mode: "duration", amount: 2, unit: "days" } },
    {
      id: "check",
      type: "if",
      config: { join: "all", conditions: [{ field: "contact.tags", op: "lacks_tag", value: "Replied" }] },
      yes: [{ id: "nudge", type: "send_email", config: { subject: "Still need a hand?", body: "Just reply to this email.", kind: "follow_up" } }],
      no: [],
    },
  ],
  goals: [{ event: "booking.made" }, { event: "deal.won" }],
  settings: { reentry: "after_finish", emailQuietHours: { from: "21:00", to: "08:00" }, emailsPerDay: null },
};

const code = v => `\`${typeof v === "string" ? v : JSON.stringify(v)}\``;
const codes = list => list.map(code).join(", ");

const triggerLine = ([type, t]) => `- \`${type}\` (${t.label}): ${code(t.config)}. ${t.note}`;
const stepLine = ([type, s]) => `- \`${type}\` (${s.label}): ${s.configs.map(code).join(" or ")}${s.note ? `. ${s.note}` : ""}`;
const mergeLine = ([trigger, keys]) => `- ${trigger === "always" ? "Every automation" : `\`${trigger}\``}: ${keys.map(k => `\`{{${k}}}\``).join(" ") || "none of its own"}`;

const AUTOMATIONS_TOPIC = `# Automations — list_automations, create_automation, update_automation

An automation is one trigger and a list of steps each contact walks through. \`create_automation\` saves a draft; nothing runs until it is published (\`update_automation\` with \`publish: true\`). Show the owner the trigger and steps and get a yes before publishing, turning one on or adding people to it. Recipes (ready-made ones) are in \`list_automations\`. \`send_text\` texts real people at the owner's cost, so show its exact words too.

## Shape

\`{ name, trigger: { type, config }, steps: [{ id, type, config, yes?, no? }], goals?, settings? }\`. Each step needs an \`id\` unique in the automation (letters, numbers); keep ids when editing. Only \`if\` and an \`until_event\` wait take \`yes\` / \`no\` lists; when a list runs out the run goes on after that step. At most ${AUTOMATION_LIMITS.steps} steps, ${AUTOMATION_LIMITS.branchDepth} levels of branches, ${AUTOMATION_LIMITS.goals} goals.

## Triggers

${Object.entries(AUTOMATION_TRIGGERS).map(triggerLine).join("\n")}

## Steps

${Object.entries(AUTOMATION_STEPS).map(stepLine).join("\n")}

## Conditions

\`{ field, op, value }\`. \`field\`: ${codes(CONDITION_FIELDS)} (\`deal.<pipelineKey>\` is the stage key of their open deal; \`contact.appointment\` is a confirmed one coming up, checked with \`exists\` or \`missing\`). \`op\`: ${codes(CONDITION_OPS)}. \`value\` is a string (\`""\` for \`exists\` / \`missing\`).

## Goals and waits

A goal \`{ event, match? }\` ends the run when it happens. Events (an \`until_event\` wait takes the same): ${Object.entries(AUTOMATION_EVENTS)
  .map(([event, key]) => (key ? `\`${event}\` (\`match.${key}\`)` : code(event)))
  .join(", ")}. A \`stageKey\` match also takes \`pipelineKey\`. Unsubscribing always ends a run that sends email.

## Settings

\`{ reentry, emailQuietHours, emailsPerDay }\`, all three. \`reentry\`: ${Object.entries(REENTRY).map(([k, v]) => `\`${k}\` (${v})`).join(", ")}. \`emailQuietHours\`: \`{ from: "21:00", to: "08:00" }\` site time, or \`null\` = off. \`emailsPerDay\`: a number, or \`null\` = the plan's ceiling.

## Merge fields

In email, text message and notification words. A field with no value is left blank. The site's own contact fields are \`{{contact.fields.<key>}}\`, and its deal fields \`{{deal.fields.<key>}}\` (the deal that changed stage, else their newest open one); a form's answers are \`{{trigger.answers.<question>}}\` (the question in lowercase, \`_\` for spaces), and an appointment's are \`{{trigger.answers.<key>}}\`, with the question keys \`get_appointment_setup\` lists.

${Object.entries(MERGE_FIELDS).map(mergeLine).join("\n")}

## Example

\`\`\`json
${JSON.stringify(AUTOMATION_EXAMPLE, null, 2)}
\`\`\``;

module.exports = {
  AUTOMATIONS_TOPIC,
  AUTOMATION_TRIGGERS,
  AUTOMATION_STEPS,
  AUTOMATION_EVENTS,
  AUTOMATION_EXAMPLE,
  AUTOMATION_LIMITS,
  CONDITION_OPS,
  MERGE_FIELDS,
  REENTRY,
};

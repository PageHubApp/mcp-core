/**
 * The `screens` style topic: how to write a custom screen. `SCREEN_EXAMPLE` is a whole one, which the app's tests save,
 * draw and press as it stands (utils/siteScreens/render.test.ts).
 */

const SCREEN_EXAMPLE = {
  name: "Today's jobs",
  lists: [
    {
      key: "jobs",
      view: {
        source: "appointments",
        conditions: [{ field: "startsAt", op: "in", value: "today" }, { field: "status", op: "is", value: ["confirmed", "completed"] }],
        columns: ["name", "phone", "startsAt", "service", "notes", "status"],
        sort: { field: "startsAt", dir: "asc" },
      },
    },
  ],
  actions: [
    { key: "on_my_way", label: "On my way", list: "jobs", steps: [{ type: "send_text", body: "Hi {{person.first_name}}, it's {{company.name}}. I'm on my way for your {{row.service}}." }] },
    { key: "done", label: "Done", list: "jobs", steps: [{ type: "mark_appointment", status: "completed" }] },
    { key: "note", label: "Add a note", list: "jobs", fields: [{ key: "note", label: "What happened", kind: "long_text", required: true }], steps: [{ type: "add_note", text: "{{note}}" }] },
  ],
  source: `{% assign jobs = lists.jobs.rows %}
<div class="flex flex-col gap-4">
  <p class="text-base-content/70">{{ today | date: '%A, %B %-d' }} · {{ lists.jobs.total }} {% if lists.jobs.total == 1 %}job{% else %}jobs{% endif %}</p>
  {% for job in jobs %}
    <section class="rounded-box border border-base-300 bg-base-200 p-4 flex flex-col gap-3{% if job.raw.status == 'completed' %} opacity-60{% endif %}">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold"><button data-open="{{ job.id }}" data-list="jobs" class="text-left underline underline-offset-4">{{ job.name | default: 'No name' }}</button></h2>
          <p class="text-base-content/70">{{ job.service }}</p>
        </div>
        <p class="font-semibold whitespace-nowrap">{{ job.raw.startsAt | date: '%-I:%M %p' }}</p>
      </div>
      {% if job.notes != blank %}<p>{{ job.notes }}</p>{% endif %}
      <div class="flex flex-wrap gap-2">
        {% if job.raw.status == 'confirmed' %}
          <button data-do="on_my_way" data-row="{{ job.id }}" class="btn btn-primary min-h-11 grow">On my way</button>
          <button data-do="done" data-row="{{ job.id }}" class="btn btn-outline min-h-11 grow">{{ 'tb/TbCheck' | icon }} Done</button>
        {% endif %}
        {% if job.phone != blank %}<a href="tel:{{ job.phone }}" class="btn btn-ghost min-h-11">{{ 'tb/TbPhone' | icon }} Call</a>{% endif %}
        <button data-do="note" data-row="{{ job.id }}" class="btn btn-ghost min-h-11">Add a note</button>
      </div>
    </section>
  {% else %}
    <p class="rounded-box border border-dashed border-base-300 p-8 text-center text-base-content/70">No jobs today.</p>
  {% endfor %}
</div>`,
};

const SCREENS_TOPIC = `# Custom screens — set_screen

A screen is a row in the site's dashboard menu, laid out the way its owner described: today's jobs with a Call button, new leads to ring, this week's stays. For the site's team, never visitors. One plain table is a view (\`set_view\`); a form with worked-out numbers is a tool (\`set_custom_tool\`). Make a screen when the layout or the buttons on each row matter.

A screen shows what the site already keeps. If it needs something nobody is asked for yet (an address on a booking), build it without and offer to add the question: what visitors see never changes for a screen until the user says yes. No live maps, sounds or refreshing by itself: say so, and give the nearest thing.

Before writing: \`list_views({ source })\` for each list's fields, and \`list_custom_tools({ options: true })\` for the steps, question kinds, pipelines and contact fields.

## Parts

- \`lists\` (up to 6): \`{ key, view }\`. \`view\` takes what \`set_view\` takes (source, collection, join, conditions, columns, sort, totals, chart), no name needed and up to 20 columns. Ask only for the columns the layout prints. Each list holds the first 50 rows, so sort by what matters and narrow with conditions. Periods like \`today\` move with the calendar.
- \`actions\` (up to 12): \`{ key, label, list, fields, steps }\`. With \`list\` it's for one row; without, for the whole screen (like Add a lead). \`fields\` are questions asked first in a dialog of the dashboard's own, as in custom tools; leave them out for a plain button.
- \`source\`: the layout, HTML + Liquid + Tailwind, up to 60,000 characters.

## What the layout can print

- \`lists.<key>.rows\`: each row has \`id\`, every column as it reads (\`row.startsAt\` is "Mar 3, 2027, 9:00 AM"), and \`row.raw.<column>\` to compare or format: numbers, true / false, choice values, ISO dates; money there is in cents. A collection's own fields are \`field_<key>\`, as \`list_views({ source })\` lists them.
- \`lists.<key>.total\` (all that match, not only the 50), \`.stats\` (\`label\`, \`value\`, \`note\`), \`.chart\` (\`title\`, \`bars\` with \`label\`, \`text\`, \`percent\` of the biggest).
- \`today\` (YYYY-MM-DD), \`me.name\`, \`company.name\` / \`.phone\` / \`.email\` / \`.address\`.
- Tags: if, unless, case, for, assign, capture, comment. \`echo\`, \`render\`, \`form\`, \`section\` and the \`raw\` filter are refused.

## What it can do

- \`<button data-do="<action key>" data-row="{{ row.id }}">\` presses an action. No \`data-row\` when the action has no list.
- \`data-open="{{ row.id }}" data-list="<list key>"\` opens that row's contact, deal, appointment or entry.
- \`<a href>\` with \`tel:\`, \`mailto:\`, \`sms:\` or \`https:\`. For a map: \`https://maps.google.com/?q={{ row.address | url_encode }}\`.
- Tabs and folds are \`<details>\`, or radio inputs with \`has-[:checked]:\` / \`peer-checked:\`. No scripts, forms, iframes or outside pictures. A picture is a media library id written in the layout: \`{{ '<media id>' | image_url: width: 400 | image_tag: alt: '…' }}\`.

## Steps

The custom tool steps, plus two on the row itself: \`{ type: "mark_appointment", status: "completed" | "no_show" }\` (a list of appointments) and \`{ type: "move_deal", stageKey }\` (a list of deals). On a row, the person is already known: texts, emails, notes and tags go to them with no person question. \`update_entry { entry: "row", values }\` changes the row when the list is a collection. Step text takes \`{{row.<column>}}\`, \`{{person.first_name}}\`, \`{{<question key>}}\`, \`{{today}}\` and \`{{company.name}}\`; a column has to be in the list to be used.

## Making it good

- Phone first: one column of cards, buttons at least \`min-h-11\`, side by side only from \`sm:\` up. The heading is already above the screen, so start with a count or the first card.
- Dashboard colors only, which follow light and dark: \`bg-base-100\` (the page), \`bg-base-200\` cards, \`border-base-300\`, \`text-base-content\` and \`/70\` for quiet text, \`btn btn-primary\` for the one main button, \`success\` / \`warning\` / \`error\` for a state. Never \`bg-white\` or a hex color. No \`h-screen\`: the frame is as tall as what's in it.
- Say something kind when a list is empty (\`{% else %}\` in the loop), and guard blank columns (\`{% if row.phone != blank %}\`).
- Hide a button that no longer applies, by \`row.raw.status\` or the like.

\`set_screen\` draws it on the site's real rows before saving and answers with what it now reads. To change one, \`get_screen\` first, then send \`edits\` with the smallest exact \`oldText\`. Try a button with \`run_screen_action({ preview: true })\`.

## A whole one

\`\`\`json
${JSON.stringify({ name: SCREEN_EXAMPLE.name, lists: SCREEN_EXAMPLE.lists, actions: SCREEN_EXAMPLE.actions }, null, 1).replace(/\n\s*/g, " ")}
\`\`\`

\`source\`:

\`\`\`liquid
${SCREEN_EXAMPLE.source}
\`\`\``;

module.exports = { SCREENS_TOPIC, SCREEN_EXAMPLE };

const importHandlers = require("./remote-import");

module.exports = {
  ...require("./remote-templates"),
  ...require("./remote-sites"),
  ...require("./remote-theme"),
  ...require("./remote-stripe"),
  ...require("./remote-paypal"),
  ...require("./remote-square"),
  ...require("./remote-promo-codes"),
  ...require("./remote-emails"),
  ...require("./remote-site-chat"),
  ...require("./remote-downloads"),
  ...require("./remote-memberships"),
  ...require("./remote-history"),
  ...require("./remote-review"),
  ...require("./remote-submissions"),
  ...require("./remote-contacts"),
  ...require("./remote-inbox"),
  ...require("./remote-texting"),
  ...require("./remote-appointments"),
  ...require("./remote-split-tests"),
  ...require("./remote-attribution"),
  ...require("./remote-calls"),
  ...require("./remote-pipeline"),
  ...require("./remote-automations"),
  ...require("./remote-apps"),
  ...require("./remote-orders"),
  ...require("./remote-calendar"),
  // Tools only — remote-import also exports helpers the stdio server reuses
  // (re-exported from ../index.js), which must not become tool names.
  import_site: importHandlers.import_site,
  get_import_status: importHandlers.get_import_status,
};

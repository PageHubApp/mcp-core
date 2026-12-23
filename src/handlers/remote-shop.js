/**
 * Shop settings: `get_shop_settings` / `set_shop_settings` over `/api/v1/sites/:id/storefront-settings`: the promo code
 * box, receipts, marketing opt-in, abandoned booking email, gift cards, shipping and tax. What is sold, and how a
 * collection takes payment, is `set_checkout`.
 */
const { apiFetch } = require("../core/api-fetch");
const { getActiveTarget } = require("../helpers/target");

const text = t => ({ content: [{ type: "text", text: t }] });
const settingsUrl = args => `/api/v1/sites/${encodeURIComponent(getActiveTarget(args).id)}/storefront-settings`;
const SWITCHES = ["allowPromoCodes", "collectEmailConsent", "abandonedBookingEmail"];
const TAX_STATUS = {
  active: "Stripe Tax is set up.",
  pending: "Stripe Tax isn't finished in the owner's Stripe account, so no tax is charged yet.",
};

/** In the words `set_shop_settings` takes. */
const readable = s => ({
  allowPromoCodes: !!s.allowPromoCodes,
  orderEmail: !!s.orderEmail?.enabled,
  collectEmailConsent: !!s.collectEmailConsent,
  abandonedBookingEmail: !!s.abandonedBookingEmail,
  giftCard: s.giftCard,
  shipping: s.shipping,
  tax: !!s.tax?.enabled,
});

const report = (head, s) => text([head, JSON.stringify(readable(s), null, 2), "Amounts are in cents.", s.tax?.enabled ? TAX_STATUS[s.taxStatus] || "Stripe couldn't say whether tax is set up." : ""].filter(Boolean).join("\n"));

module.exports = {
  /** @param {object} args - { id? } */
  async get_shop_settings(args = {}) {
    return report("Shop settings:", await apiFetch(settingsUrl(args)));
  },

  /**
   * The route replaces gift cards and shipping whole, so what wasn't passed goes back as it is now.
   * @param {object} args - { id?, allowPromoCodes?, orderEmail?, collectEmailConsent?, abandonedBookingEmail?, giftCard?, shipping?, tax? }
   */
  async set_shop_settings(args = {}) {
    const url = settingsUrl(args);
    const body = {};
    for (const k of SWITCHES) if (args[k] !== undefined) body[k] = args[k];
    if (args.orderEmail !== undefined) body.orderEmail = { enabled: args.orderEmail };
    if (args.tax !== undefined) body.tax = { enabled: args.tax };
    if (args.giftCard || args.shipping) {
      const now = await apiFetch(url);
      if (args.giftCard) body.giftCard = { ...now.giftCard, ...args.giftCard };
      if (args.shipping) {
        body.shipping = { ...now.shipping, ...args.shipping };
        if (args.shipping.freeOver === 0) delete body.shipping.freeOver;
      }
    }
    if (!Object.keys(body).length) throw new Error("Nothing to change: pass at least one setting.");
    return report("Saved. It applies to the next checkout. Shop settings now:", await apiFetch(url, { method: "PATCH", body }));
  },
};

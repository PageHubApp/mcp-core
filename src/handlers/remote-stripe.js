const { apiFetch } = require("../core/api-fetch");
const { getActiveTarget } = require("../helpers/index.js");
const { getContext } = require("../core/context");

/**
 * Resolve the active site for Stripe tools. These only apply to sites
 * (not templates) — templates don't carry credentials.
 */
function requireActiveSite(args) {
  // Only `siteId` names the site — `id` / `slug` on these tools are Stripe
  // product fields and must never be read as a target.
  let target = null;
  try {
    target = getActiveTarget(args.siteId ? { id: args.siteId } : {});
  } catch {
    // No target at all — same answer as a template target, below.
  }
  if (target?.type !== "site") {
    throw new Error(
      "Stripe tools operate on a site. Pass siteId (the local server also accepts a prior select_site)."
    );
  }
  return target.id;
}

/** How an order of a sold collection takes payment: charge at checkout, or hold the card until the owner approves. */
const CAPTURE_MODES = ["now", "hold"];

function formatItem(item) {
  const parts = [`• ${item.id} — ${item.title}`];
  if (item.price?.formatted) parts.push(item.price.formatted);
  if (item.metadata?.category) parts.push(`#${item.metadata.category}`);
  return parts.join("  ");
}

/** Connect status for a site, or null when it has no Stripe connection yet. */
async function getConnectStatus(siteId) {
  try {
    return await apiFetch(`/api/stripe/connect/account?pageId=${encodeURIComponent(siteId)}`);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

module.exports = {
  /**
   * Connect Stripe to the active site. Creates the Connect account when the
   * site has none, then returns Stripe's hosted onboarding link — identity and
   * bank details can only be entered by the owner on Stripe, never by an agent.
   */
  async stripe_connect(args = {}) {
    const siteId = requireActiveSite(args);
    let status = await getConnectStatus(siteId);

    if (status?.mode === "raw_key") {
      return {
        content: [{ type: "text", text: `Site ${siteId} is connected to Stripe with an API key. Ready to take payments. Products sync into the "products" collection; call refresh_products after changing them in Stripe.` }],
        structuredContent: { status: "ready", mode: "raw_key" },
      };
    }

    if (!status) {
      await apiFetch("/api/stripe/connect/account", { method: "POST", body: { pageId: siteId } });
      status = { mode: "connect", readyToProcessPayments: false, onboardingComplete: false };
    }

    if (status.readyToProcessPayments && status.onboardingComplete) {
      return {
        content: [{ type: "text", text: `Stripe is connected on site ${siteId} and ready to take payments. Its products are syncing into the "products" collection in the background; call refresh_products to sync now and get the count.` }],
        structuredContent: { status: "ready", mode: "connect", connectedAccountId: status.connectedAccountId },
      };
    }

    const { url } = await apiFetch("/api/stripe/connect/onboarding-link", {
      method: "POST",
      body: { pageId: siteId },
    });
    return {
      content: [
        {
          type: "text",
          text: [
            `Stripe setup for site ${siteId} needs the owner to finish on Stripe.`,
            `Give the user this link (single use, expires in a few minutes — call stripe_connect again for a fresh one):`,
            url,
            `After they finish, call stripe_connect again to confirm it's ready — that also fills the site's "products" collection from Stripe.`,
          ].join("\n"),
        },
      ],
      structuredContent: { status: "onboarding_required", mode: "connect", url },
    };
  },

  /**
   * Make a collection sellable (or stop selling it) through the site's payment
   * gateways (Stripe, PayPal and / or Square). Wraps `/api/v1/sites/:id/checkout`.
   */
  async set_checkout(args = {}) {
    const siteId = requireActiveSite(args);
    const slug = String(args.collectionSlug || "").trim().toLowerCase();
    if (!slug) throw new Error("collectionSlug is required.");
    const base = `/api/v1/sites/${encodeURIComponent(siteId)}/checkout`;

    if (args.remove) {
      await apiFetch(`${base}?collectionSlug=${encodeURIComponent(slug)}`, { method: "DELETE" });
      return { content: [{ type: "text", text: `Checkout removed from collection "${slug}".` }] };
    }

    // The values `fieldMap.capture` stores (CheckoutConfig, the dashboard's CaptureChoice). The spec's "request" mode
    // (docs/features/request-to-book.md) isn't built yet, so it isn't accepted here.
    if (args.capture !== undefined && !CAPTURE_MODES.includes(args.capture)) {
      throw new Error(`capture must be "now" or "hold".`);
    }

    // A save replaces the map, so the owner's hold, cancellation policy and agreement go back with it.
    const { configs = [] } = await apiFetch(base);
    const existing = configs.find(c => c.collectionSlug === slug);
    // A client whose tool list has no `capture` (a pinned directory listing) can't make the choice: its new config
    // charges at checkout, as before capture existed, and the reply says how the owner switches.
    const captureOffered = getContext().acceptsArg?.("set_checkout", "capture") ?? true;
    if (!existing && !args.capture && captureOffered) {
      throw new Error(
        `Ask the owner how "${slug}" takes payment, then call again with capture: "now" (charge at checkout) or "hold" (hold the card until they approve each order).`
      );
    }
    const { priceId, price, inventory, variants, ...settings } = existing?.fieldMap ?? {};
    const fieldMap = { ...settings };
    if (args.capture) fieldMap.capture = args.capture;
    if (args.priceIdField) fieldMap.priceId = args.priceIdField;
    if (args.priceField) fieldMap.price = args.priceField;
    if (args.inventoryField) fieldMap.inventory = args.inventoryField;
    if (args.variantsField) fieldMap.variants = args.variantsField;

    const { config } = await apiFetch(base, {
      method: "POST",
      body: { collectionSlug: slug, provider: "stripe", fieldMap },
    });
    const [connect, paypal, square] = await Promise.all([
      getConnectStatus(siteId),
      apiFetch(`/api/v1/sites/${encodeURIComponent(siteId)}/paypal`).catch(() => null),
      apiFetch(`/api/v1/sites/${encodeURIComponent(siteId)}/square`).catch(() => null),
    ]);
    const stripeReady =
      connect?.mode === "raw_key" || (connect?.readyToProcessPayments && connect?.onboardingComplete);
    const paypalReady = !!(paypal?.connected && paypal?.paymentsReceivable);
    const squareReady = !!(square?.connected && !square?.revoked);
    return {
      content: [
        {
          type: "text",
          text: [
            `Checkout enabled on collection "${slug}" (${
              config.fieldMap?.priceId ? `charges Stripe price from "${config.fieldMap.priceId}"` : `charges the numeric "price" field`
            }, ${config.fieldMap?.capture === "hold" ? "holds the card until the owner approves" : "charges at checkout"}). Add-to-cart buttons on rows of this collection now sell it.`,
            !existing && !captureOffered
              ? `The owner can switch it to holding the card until they approve each order on the dashboard's Shop page.`
              : null,
            stripeReady || paypalReady || squareReady
              ? null
              : `No payments are connected yet: call stripe_connect, paypal_connect or square_connect before sending anyone to buy.`,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      structuredContent: { config, stripeReady: !!stripeReady, paypalReady, squareReady },
    };
  },

  /**
   * Sync the live Stripe catalog into the site's `products` collection — the
   * same sync as the dashboard "Refresh products" button. The connect paths run
   * it once on their own; this is for "I changed products in Stripe".
   */
  async refresh_products(args = {}) {
    const siteId = requireActiveSite(args);
    const data = await apiFetch(
      `/api/v1/sites/${encodeURIComponent(siteId)}/stripe?action=refresh`,
      { method: "POST", body: {} }
    );
    const count = data.productCount ?? 0;
    return {
      content: [
        {
          type: "text",
          text: count
            ? `Synced ${count} product(s) from Stripe into the "products" collection on site ${siteId} (${data.added} added, ${data.updated} updated, ${data.deleted} removed).`
            : `Synced site ${siteId}: Stripe has no active products yet. Add them in Stripe, then call refresh_products again.`,
        },
      ],
      structuredContent: data,
    };
  },

  async stripe_search_products(args = {}) {
    const siteId = requireActiveSite(args);
    const qs = new URLSearchParams({ action: "search" });
    if (args.query) qs.set("q", args.query);
    if (args.category) qs.set("category", args.category);
    if (args.limit) qs.set("limit", String(args.limit));
    if (args.sort) qs.set("sort", args.sort);
    const data = await apiFetch(
      `/api/v1/sites/${encodeURIComponent(siteId)}/stripe?${qs.toString()}`
    );
    const items = data.items || [];
    const lines = items.length ? items.slice(0, 50).map(formatItem) : ["No products matched."];
    return {
      content: [
        {
          type: "text",
          text: [
            `Found ${items.length} product(s) on site ${siteId}${args.query ? ` matching "${args.query}"` : ""}:`,
            ...lines,
          ].join("\n"),
        },
      ],
      structuredContent: { items },
    };
  },

  async stripe_list_categories(args = {}) {
    const siteId = requireActiveSite(args);
    const data = await apiFetch(
      `/api/v1/sites/${encodeURIComponent(siteId)}/stripe?action=categories`
    );
    const items = data.items || [];
    const lines = items.length
      ? items.map(c => `• ${c.slug} — ${c.metadata?.count || 0} product(s)`)
      : ["No categories found. Set metadata.category on products in Stripe."];
    return {
      content: [
        {
          type: "text",
          text: [`Categories on site ${siteId}:`, ...lines].join("\n"),
        },
      ],
      structuredContent: { items },
    };
  },

  async stripe_get_product(args = {}) {
    const siteId = requireActiveSite(args);
    if (!args.id && !args.slug) {
      throw new Error("id (Stripe product id) or slug is required.");
    }
    const qs = new URLSearchParams({ action: "product" });
    if (args.id) qs.set("id", args.id);
    if (args.slug) qs.set("slug", args.slug);
    const data = await apiFetch(
      `/api/v1/sites/${encodeURIComponent(siteId)}/stripe?${qs.toString()}`
    );
    if (!data.item) {
      return {
        content: [{ type: "text", text: `No product found.` }],
        structuredContent: { item: null },
      };
    }
    const item = data.item;
    return {
      content: [
        {
          type: "text",
          text: [
            `Product ${item.id}`,
            `  Title: ${item.title}`,
            `  Slug: ${item.slug || "(none)"}`,
            `  Price: ${item.price?.formatted || "(unset)"}`,
            item.priceRange ? `  Range: ${item.priceRange.formatted}` : null,
            item.description ? `  Description: ${item.description.slice(0, 200)}` : null,
            item.metadata?.category ? `  Category: ${item.metadata.category}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      structuredContent: { item },
    };
  },
};

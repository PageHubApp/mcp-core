/**
 * Square connection for a site — wraps `/api/v1/sites/:id/square` (app repo: docs/features/square-checkout.md).
 *
 * The owner signs in to Square from a link (OAuth); only they can finish it, so `connect` hands back the link. The
 * agent can then pick which of the owner's Square locations takes the money, or disconnect.
 */

const { apiFetch } = require("../core/api-fetch");
const { getContext } = require("../core/context");

function activeSiteId(args) {
  const id = args?.id || getContext().activeSite?.id;
  if (!id) throw new Error("Site id is required (none provided and no active site set).");
  return id;
}

const text = t => ({ content: [{ type: "text", text: t }] });

const where = l => `${l.name} (${String(l.currency || "").toUpperCase()})`;

function describe(s, siteId) {
  if (!s.configured) return "Square isn't available on PageHub yet. Payments go through Stripe: stripe_connect.";
  if (s.connected && s.revoked) {
    return `Square disconnected PageHub from site ${siteId}: the owner reconnects on the Shop page (or square_connect with connect: true).`;
  }
  if (s.connected) {
    const lines = [
      s.location
        ? `Square is connected to site ${siteId}: payments go to ${s.businessName || "the owner's Square account"}, ${where(s.location)}. A data-cart="checkout" button with data-cart-gateway="square" pays with Square.`
        : `Square is connected to site ${siteId} (${s.businessName || "the owner's Square account"}) but no location takes the money yet: pick one with locationId.`,
    ];
    if (!s.on) lines.push("Square payments are paused on PageHub right now; buyers pay another way until they're back.");
    if ((s.locations || []).length > 1) lines.push(`Locations (locationId): ${s.locations.map(l => `${l.id} ${where(l)}`).join(", ")}.`);
    if (s.error) lines.push(s.error);
    return lines.join("\n");
  }
  return s.on
    ? `Square isn't connected to site ${siteId}. square_connect with connect: true returns a sign-in link for the owner.`
    : "Square connecting is switched off right now. Payments go through Stripe or PayPal: stripe_connect, paypal_connect.";
}

module.exports = {
  /**
   * Show or set the site's Square connection.
   * @param {object} args - { id?, connect?, locationId?, disconnect? }
   */
  async square_connect(args = {}) {
    const siteId = activeSiteId(args);
    const path = `/api/v1/sites/${encodeURIComponent(siteId)}/square`;
    if (args.disconnect) {
      await apiFetch(path, { method: "DELETE" });
      return text(`Square is disconnected from site ${siteId}. Past Square orders stay on the Orders page; refunding one needs Square connected again.`);
    }
    if (args.connect) {
      const { authorizeUrl } = await apiFetch(path, { method: "PUT", body: { action: "connect" } });
      return text(
        `Give the owner this link to sign in to Square (only they can finish it):\n${authorizeUrl}\n\nIt works for 10 minutes. Call square_connect again afterwards to confirm.`
      );
    }
    if (args.locationId) {
      const s = await apiFetch(path, { method: "PUT", body: { locationId: String(args.locationId) } });
      return text(describe(s, siteId));
    }
    return text(describe(await apiFetch(path), siteId));
  },
};

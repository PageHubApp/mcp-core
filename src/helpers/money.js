/**
 * Money from the app's routes is in minor units (Stripe's): 12000 USD is $120.00, 12000 JPY is ¥12,000. The digit
 * count comes from the currency itself, so yen never shows a hundredth. What a caller types is in major units.
 */

/** Stripe keeps two minor digits for these, though Intl shows none (app repo: utils/minorUnits.ts). */
const STRIPE_TWO_DIGIT = new Set(["ISK", "UGX"]);

function digitsOf(currency) {
  if (STRIPE_TWO_DIGIT.has(String(currency).toUpperCase())) return 2;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}

/** "$120.00", "¥12,000", "€4.50". An unknown code prints as "12.00 XYZ". */
function formatMoney(amount, currency = "usd") {
  const code = String(currency || "usd").toUpperCase();
  const major = Number(amount || 0) / 10 ** digitsOf(code);
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: code }).format(major);
  } catch {
    return `${major.toFixed(2)} ${code}`;
  }
}

/** A caller's amount in major units (12.5) as minor units. Refuses what it would have to round or guess. */
function toMinorUnits(major, currency = "usd") {
  const code = String(currency || "usd").toUpperCase();
  const digits = digitsOf(code);
  if (typeof major !== "number" || !Number.isFinite(major) || major < 0) throw new Error("An amount is a number, 0 or more, with no currency sign or commas. Nothing was changed.");
  const scaled = major * 10 ** digits;
  const minor = Math.round(scaled);
  if (Math.abs(scaled - minor) > 1e-6) throw new Error(`${major} has more decimal places than ${code} has (${digits}). Nothing was changed.`);
  return minor;
}

module.exports = { digitsOf, formatMoney, toMinorUnits };

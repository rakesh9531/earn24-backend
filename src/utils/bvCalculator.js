/**
 * Shared Business Volume (BV) calculation helpers so Product Details,
 * Cart, and Order Checkout always produce identical BV values for both
 * base offers and variants.
 */

const normalizeBvGenerationPct = (bvGenerationPct) => {
  const parsed = Number(bvGenerationPct);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 80.0;
};

/**
 * Resolves the effective purchase price for a variant, falling back to
 * the parent offer's purchase_price when the variant has 0/null.
 */
const resolveEffectivePurchasePrice = (variantPurchasePrice, productPurchasePrice) => {
  const vp = parseFloat(variantPurchasePrice || 0);
  if (Number.isFinite(vp) && vp > 0) return vp;
  const pp = parseFloat(productPurchasePrice || 0);
  return Number.isFinite(pp) && pp > 0 ? pp : 0;
};

/**
 * Computes per-unit BV earned using either fixed admin margin percentage
 * or net profit (selling price - purchase price - GST) * bvGenerationPct.
 */
const computeUnitBv = ({
  price,
  purchasePrice = 0,
  gstPercent = 0,
  adminMarginPercent = 0,
  bvGenerationPct = 80.0,
}) => {
  const effectivePrice = parseFloat(price || 0);
  if (!Number.isFinite(effectivePrice) || effectivePrice <= 0) return 0;

  const bvFactor = normalizeBvGenerationPct(bvGenerationPct) / 100;
  const marginPct = parseFloat(adminMarginPercent || 0);

  if (Number.isFinite(marginPct) && marginPct > 0) {
    return Math.max(0, effectivePrice * (marginPct / 100) * bvFactor);
  }

  const cost = parseFloat(purchasePrice || 0);
  const gst = parseFloat(gstPercent || 0);
  const grossProfit = effectivePrice - (Number.isFinite(cost) ? cost : 0);
  const gstAmount = (effectivePrice * (Number.isFinite(gst) ? gst : 0)) / 100;
  const netProfit = grossProfit - gstAmount;
  return Math.max(0, netProfit > 0 ? netProfit * bvFactor : 0);
};

/**
 * Attaches formatted `bv_earned` strings to each variant object.
 */
const attachVariantBv = (
  variants,
  productPricing,
  bvGenerationPct = 80.0,
  { stripPurchasePrice = true } = {}
) => {
  if (!Array.isArray(variants)) return [];
  return variants.map((variant) => {
    const unitBv = computeUnitBv({
      price: variant?.price || productPricing?.selling_price || 0,
      purchasePrice: resolveEffectivePurchasePrice(
        variant?.purchase_price,
        productPricing?.purchase_price
      ),
      gstPercent: productPricing?.gst_percentage || 0,
      adminMarginPercent: productPricing?.admin_margin_percent || 0,
      bvGenerationPct,
    });
    const nextVariant = {
      ...variant,
      bv_earned: unitBv.toFixed(2),
    };
    if (stripPurchasePrice) {
      delete nextVariant.purchase_price;
    }
    return nextVariant;
  });
};

/**
 * SQL expression for variant `bv_earned` inside correlated JSON_OBJECT subqueries.
 */
const buildVariantBvSqlExpr = (bvGenerationPct = 80.0) => {
  const bvFactor = normalizeBvGenerationPct(bvGenerationPct) / 100;
  return `ROUND(GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (COALESCE(spv.price, sp.selling_price) * (sp.admin_margin_percent / 100)) * ${bvFactor}, ((COALESCE(spv.price, sp.selling_price) - COALESCE(NULLIF(spv.purchase_price, 0), IFNULL(sp.purchase_price, 0))) - ((COALESCE(spv.price, sp.selling_price) * IFNULL(h.gst_percentage, 0)) / 100)) * ${bvFactor})), 2)`;
};

module.exports = {
  computeUnitBv,
  resolveEffectivePurchasePrice,
  attachVariantBv,
  buildVariantBvSqlExpr,
};

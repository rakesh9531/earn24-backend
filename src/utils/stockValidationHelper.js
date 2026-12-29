/**
 * Shared variant-aware cart stock evaluation helper.
 * Evaluates every item in a cart/checkout list and returns ALL insufficient or
 * out-of-stock items instead of stopping at the first item.
 */

const isFlagFalse = (val) => val === 0 || val === '0' || val === false || val === 'false';

const resolveAvailableStock = (item) => {
  if (!item) return 0;

  if (isFlagFalse(item.sp_is_active)) return 0;
  if (item.variant_id && isFlagFalse(item.spv_is_active)) return 0;

  const rawStock = item.variant_id
    ? (item.variant_stock_quantity !== undefined && item.variant_stock_quantity !== null
        ? item.variant_stock_quantity
        : item.stock_available)
    : (item.product_stock_quantity !== undefined && item.product_stock_quantity !== null
        ? item.product_stock_quantity
        : item.stock_available);

  const numericStock = Number(rawStock);
  if (Number.isNaN(numericStock) || numericStock < 0) return 0;
  return Math.floor(numericStock);
};

const buildItemDisplayName = (item) => {
  const baseName = item.product_name || item.name || 'Product';
  const variantLabel = item.variant_title || [item.variant_color, item.variant_size].filter(Boolean).join(' ');
  if (variantLabel && !String(baseName).includes(variantLabel)) {
    return `${baseName} (${variantLabel})`;
  }
  return baseName;
};

const evaluateCartStockIssues = (items = []) => {
  const stockIssues = [];

  for (const item of items) {
    const requestedQty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const availableStock = resolveAvailableStock(item);

    if (availableStock <= 0 || requestedQty > availableStock) {
      const displayName = buildItemDisplayName(item);
      const outOfStock = availableStock <= 0;
      stockIssues.push({
        cart_item_id: item.cart_item_id || item.id || null,
        offer_id: item.seller_product_id || item.offer_id || null,
        seller_product_id: item.seller_product_id || item.offer_id || null,
        seller_product_variant_id: item.seller_product_variant_id || item.variant_id || null,
        product_id: item.product_id || null,
        product_name: displayName,
        requested_qty: requestedQty,
        available_stock: availableStock,
        out_of_stock: outOfStock,
        display_text: outOfStock
          ? `${displayName} - Out of stock`
          : `${displayName} - Only ${availableStock} left`,
      });
    }
  }

  return stockIssues;
};

const formatStockIssuesSummary = (stockIssues = []) => {
  if (!stockIssues.length) return '';
  return `Insufficient stock for:\n${stockIssues.map((issue) => `• ${issue.display_text}`).join('\n')}`;
};

module.exports = {
  resolveAvailableStock,
  buildItemDisplayName,
  evaluateCartStockIssues,
  formatStockIssuesSummary,
};

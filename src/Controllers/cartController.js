const db = require('../../db');
const { computeUnitBv, resolveEffectivePurchasePrice } = require('../utils/bvCalculator');
const { evaluateCartStockIssues, resolveAvailableStock } = require('../utils/stockValidationHelper');

// --- AUTOMATIC SCHEMA MIGRATION: REMOVE RESTRICTIVE UNIQUE INDEX ON CART ITEMS ---
(async () => {
    try {
        await db.query("ALTER TABLE cart_items DROP INDEX cart_product_unique");
        console.log("✅ Successfully dropped legacy cart_product_unique constraint!");
    } catch (e) {}
    try {
        await db.query("ALTER TABLE cart_items DROP INDEX unique_cart_product");
    } catch (e) {}
    try {
        await db.query("ALTER TABLE cart_items DROP INDEX cart_id_seller_product_id");
    } catch (e) {}
    try {
        const [indexes] = await db.query("SHOW INDEX FROM cart_items WHERE Key_name != 'PRIMARY' AND Non_unique = 0");
        for (const idx of indexes) {
            if (idx.Key_name !== 'PRIMARY') {
                try {
                    await db.query(`ALTER TABLE cart_items DROP INDEX \`${idx.Key_name}\``);
                    console.log(`✅ Dropped non-unique index ${idx.Key_name} from cart_items`);
                } catch (err) {}
            }
        }
    } catch (e) {}
})();

// Helper function to get or create a cart for a user
const getOrCreateCart = async (connection, userId) => {
    let [cart] = await connection.query('SELECT id FROM carts WHERE user_id = ?', [userId]);
    if (cart.length === 0) {
        const [newCart] = await connection.query('INSERT INTO carts (user_id) VALUES (?)', [userId]);
        return newCart.insertId;
    }
    return cart[0].id;
};

// ==========================================================
// === GET /?pincode=... - Get cart items with availability ===
// ==========================================================
exports.getCart = async (req, res) => {
    const userId = req.user.id;
    const { pincode, cartItemIds } = req.query;
    const activePincode = (pincode && pincode !== 'ALL' && pincode !== 'null') ? pincode : '';

    try {
        const cartId = await getOrCreateCart(db, userId);

        const [settingsRows] = await db.query("SELECT setting_key, setting_value FROM app_settings WHERE setting_key = 'bv_generation_pct_of_profit'");
        const bvSetting = settingsRows.find(s => s.setting_key === 'bv_generation_pct_of_profit');
        const bvGenerationPct = bvSetting ? parseFloat(bvSetting.setting_value) : 80.0;

        // Auto-migration: ensure seller_product_variant_id column exists
        try {
            await db.query("ALTER TABLE cart_items ADD COLUMN seller_product_variant_id INT NULL AFTER seller_product_id");
        } catch (e) {
            // Column already exists
        }

        let query = `
            SELECT 
                ci.id as cart_item_id, ci.quantity, ci.seller_product_variant_id,
                sp.id as offer_id, p.id as product_id,
                IF(spv.id IS NOT NULL, CONCAT(p.name, ' (', IFNULL(spv.title, CONCAT(IFNULL(spv.color,''), ' ', IFNULL(spv.size,''))), ')'), p.name) as name,
                COALESCE(spv.variant_image_url, p.main_image_url) as main_image_url,
                b.name as brand_name,
                COALESCE(spv.price, sp.selling_price) as selling_price,
                COALESCE(spv.mrp, sp.mrp) as mrp,
                sp.minimum_order_quantity,
                COALESCE(spv.stock_quantity, sp.quantity) as stock_quantity,
                sp.quantity as product_stock_quantity,
                spv.stock_quantity as variant_stock_quantity,
                sp.is_active as sp_is_active,
                IFNULL(spv.is_active, 1) as spv_is_active,
                COALESCE(NULLIF(spv.purchase_price, 0), sp.purchase_price) as purchase_price, h.gst_percentage,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                s.display_name as seller_name,
                spv.title as variant_title, spv.color as variant_color, spv.size as variant_size, spv.sku as variant_sku,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (COALESCE(spv.price, sp.selling_price) * (sp.admin_margin_percent / 100)) * (? / 100), ((COALESCE(spv.price, sp.selling_price) - COALESCE(NULLIF(spv.purchase_price, 0), IFNULL(sp.purchase_price, 0))) - ((COALESCE(spv.price, sp.selling_price) * IFNULL(h.gst_percentage, 0)) / 100)) * (? / 100))) as bv_earned,
                (
                    ? = '' 
                    OR p.is_universal_pincode = 1
                    OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = ci.seller_product_id AND spp_c.pincode = 'ALL')
                    OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = ci.seller_product_id)
                    OR EXISTS (SELECT 1 FROM seller_product_pincodes spp WHERE spp.seller_product_id = ci.seller_product_id AND spp.pincode = ?)
                ) AS is_available
            FROM cart_items ci
            JOIN seller_products sp ON ci.seller_product_id = sp.id
            JOIN products p ON sp.product_id = p.id
            JOIN sellers s ON sp.seller_id = s.id
            LEFT JOIN seller_product_variants spv ON ci.seller_product_variant_id = spv.id
            LEFT JOIN brands b ON p.brand_id = b.id
            LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
            WHERE ci.cart_id = ?
        `;
        
        const params = [bvGenerationPct, bvGenerationPct, activePincode, activePincode, cartId];

        // Handle filtering by selected items if cartItemIds is provided
        if (cartItemIds) {
            let idsArray;
            if (Array.isArray(cartItemIds)) {
                idsArray = cartItemIds;
            } else {
                idsArray = cartItemIds.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
            }
            
            if (idsArray.length > 0) {
                query += ` AND ci.id IN (?)`;
                params.push(idsArray);
            }
        }

        const [items] = await db.query(query, params);
        res.status(200).json({ status: true, data: items });

    } catch (error) {
        console.error("Error fetching cart:", error);
        res.status(500).json({ status: false, message: 'Failed to fetch cart.' });
    }
};

// POST /add - Add an item to the cart (with variant support)
exports.addItemToCart = async (req, res) => {
    const userId = req.user.id;
    const { sellerProductId, variantId, quantity } = req.body;

    if (!sellerProductId || !quantity || quantity < 1) {
        return res.status(400).json({ status: false, message: 'Product ID and a valid quantity are required.' });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const cartId = await getOrCreateCart(connection, userId);

        let actualSellerProductId = sellerProductId;
        const userPincode = req.body.pincode || '';
        const targetProductId = req.body.productId || req.body.product_id;

        if (targetProductId) {
            // Verify if sellerProductId really matches this target product
            const [matchCheck] = await connection.query(
                "SELECT id FROM seller_products WHERE id = ? AND product_id = ?",
                [sellerProductId, targetProductId]
            );
            if (matchCheck.length === 0) {
                // If it doesn't match, find the appropriate active seller offer for this product
                const [spByProduct] = await connection.query(`
                    SELECT sp.id 
                    FROM seller_products sp 
                    JOIN products p ON sp.product_id = p.id
                    WHERE sp.product_id = ? AND sp.is_active = TRUE
                    ORDER BY 
                      (CASE 
                        WHEN (
                          ? = '' 
                          OR p.is_universal_pincode = 1 
                          OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = 'ALL')
                          OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id)
                          OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = ?)
                        ) THEN 1 ELSE 2 END) ASC,
                      sp.selling_price ASC LIMIT 1
                `, [targetProductId, userPincode, userPincode]);
                if (spByProduct.length > 0) {
                    actualSellerProductId = spByProduct[0].id;
                }
            }
        } else {
            const [spCheck] = await connection.query("SELECT id FROM seller_products WHERE id = ?", [sellerProductId]);
            if (spCheck.length === 0) {
                const [spByProduct] = await connection.query(`
                    SELECT sp.id 
                    FROM seller_products sp 
                    JOIN products p ON sp.product_id = p.id
                    WHERE sp.product_id = ? AND sp.is_active = TRUE
                    ORDER BY 
                      (CASE 
                        WHEN (
                          ? = '' 
                          OR p.is_universal_pincode = 1 
                          OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = 'ALL')
                          OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id)
                          OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = ?)
                        ) THEN 1 ELSE 2 END) ASC,
                      sp.selling_price ASC LIMIT 1
                `, [sellerProductId, userPincode, userPincode]);
                if (spByProduct.length > 0) {
                    actualSellerProductId = spByProduct[0].id;
                }
            }
        }

        let existingRows = [];
        if (variantId) {
            const [rows] = await connection.query(
                "SELECT id, quantity FROM cart_items WHERE cart_id = ? AND seller_product_id = ? AND seller_product_variant_id = ?",
                [cartId, actualSellerProductId, variantId]
            );
            existingRows = rows;
        } else {
            const [rows] = await connection.query(
                "SELECT id, quantity FROM cart_items WHERE cart_id = ? AND seller_product_id = ? AND (seller_product_variant_id IS NULL OR seller_product_variant_id = 0)",
                [cartId, actualSellerProductId]
            );
            existingRows = rows;
        }

        if (existingRows && existingRows.length > 0) {
            await connection.query(
                "UPDATE cart_items SET quantity = quantity + ? WHERE id = ?",
                [quantity, existingRows[0].id]
            );
        } else {
            await connection.query(
                "INSERT INTO cart_items (cart_id, seller_product_id, seller_product_variant_id, quantity) VALUES (?, ?, ?, ?)",
                [cartId, actualSellerProductId, variantId || null, quantity]
            );
        }

        await connection.commit();
        
        res.status(200).json({ status: true, message: 'Item added to cart.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error("Error adding item to cart:", error);
        res.status(500).json({ status: false, message: 'Failed to add item to cart.' });
    } finally {
        if (connection) connection.release();
    }
};

// PUT /update/:itemId - Update item quantity
exports.updateCartItem = async (req, res) => {
    const userId = req.user.id;
    const { itemId } = req.params;
    const { quantity } = req.body;

    if (!quantity || quantity < 1) {
        return res.status(400).json({ status: false, message: 'A valid quantity is required.' });
    }

    try {
        const [itemRows] = await db.query(
            `SELECT ci.quantity, sp.minimum_order_quantity 
             FROM cart_items ci 
             JOIN carts c ON ci.cart_id = c.id 
             JOIN seller_products sp ON ci.seller_product_id = sp.id 
             WHERE ci.id = ? AND c.user_id = ?`,
            [itemId, userId]
        );

        if (itemRows.length === 0) {
            return res.status(404).json({ status: false, message: 'Cart item not found.' });
        }

        const minOrderQty = itemRows[0].minimum_order_quantity || 1;
        if (quantity < minOrderQty) {
            return res.status(400).json({ 
                status: false, 
                message: `Minimum order quantity for this item is ${minOrderQty}.` 
            });
        }

        const query = `
            UPDATE cart_items ci
            JOIN carts c ON ci.cart_id = c.id
            SET ci.quantity = ?
            WHERE ci.id = ? AND c.user_id = ?
        `;
        await db.query(query, [quantity, itemId, userId]);

        res.status(200).json({ status: true, message: 'Cart updated successfully.' });
    } catch (error) {
        console.error("Error updating cart item:", error);
        res.status(500).json({ status: false, message: 'Failed to update cart item.' });
    }
};

// DELETE /remove/:itemId - Remove an item from the cart
exports.removeCartItem = async (req, res) => {
    const userId = req.user.id;
    const { itemId } = req.params;

    try {
        const query = `
            DELETE ci FROM cart_items ci
            JOIN carts c ON ci.cart_id = c.id
            WHERE ci.id = ? AND c.user_id = ?
        `;
        const [result] = await db.query(query, [itemId, userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ status: false, message: 'Cart item not found.' });
        }
        res.status(200).json({ status: true, message: 'Item removed from cart.' });
    } catch (error) {
        console.error("Error removing cart item:", error);
        res.status(500).json({ status: false, message: 'Failed to remove item.' });
    }
};

// DELETE /clear - Clear all items from the cart
exports.clearCart = async (req, res) => {
    const userId = req.user.id;
    try {
        const cartId = await getOrCreateCart(db, userId);
        await db.query('DELETE FROM cart_items WHERE cart_id = ?', [cartId]);
        res.status(200).json({ status: true, message: 'Cart cleared.' });
    } catch (error) {
        console.error("Error clearing cart:", error);
        res.status(500).json({ status: false, message: 'Failed to clear cart.' });
    }
};

// --- FINAL CHECKOUT VALIDATION ---
exports.validateCartForCheckout = async (req, res) => {
    const { pincode, items } = req.body;

    if (!pincode || !items || !Array.isArray(items)) {
        return res.status(400).json({ status: false, message: 'Pincode and cart items are required.' });
    }

    try {
        if (items.length === 0) {
            return res.status(200).json({ status: true, data: [] });
        }

        const offerIds = items.map(item => item.offer_id).filter(Boolean);
        const variantIds = items.map(item => item.seller_product_variant_id).filter(Boolean);

        const [settingsRows] = await db.query(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'bv_generation_pct_of_profit'"
        );
        const bvGenerationPct = settingsRows[0] ? parseFloat(settingsRows[0].setting_value) : 80.0;

        const [rows] = await db.query(
            `SELECT 
                sp.id as offer_id,
                p.id as product_id,
                p.name as product_name,
                sp.selling_price,
                sp.mrp,
                sp.quantity as product_stock_quantity,
                sp.is_active as sp_is_active,
                sp.purchase_price,
                sp.admin_margin_percent,
                h.gst_percentage,
                p.is_universal_pincode,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                (SELECT COUNT(*) FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode != 'ALL') as restriction_count,
                EXISTS(SELECT 1 FROM seller_product_pincodes spp WHERE spp.seller_product_id = sp.id AND (spp.pincode = ? OR spp.pincode = 'ALL')) as is_matched
            FROM seller_products sp
            JOIN products p ON sp.product_id = p.id
            LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
            WHERE sp.id IN (?)`,
            [pincode, offerIds]
        );

        let variantMap = {};
        if (variantIds.length > 0) {
            const [variantRows] = await db.query(
                "SELECT id, title, price, mrp, purchase_price, stock_quantity as variant_stock_quantity, IFNULL(is_active, 1) as spv_is_active FROM seller_product_variants WHERE id IN (?)",
                [variantIds]
            );
            variantMap = variantRows.reduce((acc, v) => {
                acc[v.id] = v;
                return acc;
            }, {});
        }

        const infoMap = rows.reduce((acc, row) => {
            acc[row.offer_id] = row;
            return acc;
        }, {});

        const stockCheckPayload = [];
        const validatedItems = items.map(item => {
            const info = infoMap[item.offer_id];
            const variantInfo = item.seller_product_variant_id ? variantMap[item.seller_product_variant_id] : null;
            let isAvailable = true;
            let isCodAvailable = true;
            let liveSellingPrice = item.selling_price;
            let liveMrp = item.mrp;
            let liveBvEarned = item.bv_earned;
            let liveStock = item.stock_quantity;

            if (info) {
                if (info.is_universal_pincode === 1 || info.restriction_count === 0) {
                    isAvailable = true;
                } else {
                    isAvailable = info.is_matched === 1;
                }
                isCodAvailable = Number(info.is_cod_available) !== 0;

                liveSellingPrice = variantInfo && variantInfo.price ? variantInfo.price : info.selling_price;
                liveMrp = variantInfo && variantInfo.mrp ? variantInfo.mrp : info.mrp;
                const effectivePurchasePrice = resolveEffectivePurchasePrice(
                    variantInfo ? variantInfo.purchase_price : 0,
                    info.purchase_price
                );
                liveBvEarned = computeUnitBv({
                    price: liveSellingPrice,
                    purchasePrice: effectivePurchasePrice,
                    gstPercent: info.gst_percentage,
                    adminMarginPercent: info.admin_margin_percent,
                    bvGenerationPct,
                }).toFixed(2);

                const stockRow = {
                    cart_item_id: item.cart_item_id || item.id,
                    offer_id: item.offer_id,
                    seller_product_id: item.offer_id,
                    seller_product_variant_id: item.seller_product_variant_id || null,
                    variant_id: variantInfo ? variantInfo.id : null,
                    product_id: info.product_id,
                    product_name: info.product_name || item.name,
                    variant_title: variantInfo?.title || item.variant_title || null,
                    quantity: item.quantity,
                    product_stock_quantity: info.product_stock_quantity,
                    variant_stock_quantity: variantInfo ? variantInfo.variant_stock_quantity : null,
                    sp_is_active: info.sp_is_active,
                    spv_is_active: variantInfo ? variantInfo.spv_is_active : 1,
                };
                liveStock = resolveAvailableStock(stockRow);
                if (isAvailable) {
                    stockCheckPayload.push(stockRow);
                }
            }
            return {
                ...item,
                selling_price: liveSellingPrice,
                mrp: liveMrp,
                bv_earned: liveBvEarned,
                stock_quantity: liveStock,
                is_available: isAvailable,
                is_cod_available: isCodAvailable
            };
        });

        const stockIssues = evaluateCartStockIssues(stockCheckPayload);

        res.status(200).json({ status: true, data: validatedItems, stockIssues });

    } catch (error) {
        console.error("Error validating cart for checkout:", error);
        res.status(500).json({ status: false, message: 'Failed to validate cart.' });
    }
};

/*
=============================================================================
                          PREVIOUS CODE REFERENCE
=============================================================================

const db = require('../../db');

// Helper function to get or create a cart for a user ...
// (Includes previous versions of getCart, addItemToCart, etc.)

=============================================================================
*/
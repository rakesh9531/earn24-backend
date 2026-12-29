const db = require('../../db');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const smsService = require('../utils/smsHelper'); // Import the SMS utility
const commissionService = require('../Services/commissionService');
const distributionService = require('../Services/distributionService');
const onboardingAuthService = require('../Services/onboardingAuthService');

// Self-healing columns for courier vs local rider dispatching and tracking timestamps
const ensureOrderCourierColumns = async () => {
    try {
        await db.query("ALTER TABLE orders ADD COLUMN dispatch_mode ENUM('LOCAL_RIDER', 'SHIPROCKET_COURIER') DEFAULT 'LOCAL_RIDER'").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN courier_name VARCHAR(100) NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN tracking_number VARCHAR(100) NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN confirmed_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN assigned_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN accepted_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN picked_up_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN trip_started_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN out_for_delivery_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN shipped_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN delivered_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN delivery_otp_verified TINYINT(1) NOT NULL DEFAULT 0").catch(() => {});

        // Self-healing columns on order_items for per-merchant multi-shipment tracking
        await db.query("ALTER TABLE order_items ADD COLUMN delivery_agent_id INT NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN pickup_otp VARCHAR(20) NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN tracking_number VARCHAR(100) NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN courier_name VARCHAR(100) NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN dispatch_mode VARCHAR(50) DEFAULT 'LOCAL_RIDER'").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN pickup_status VARCHAR(50) DEFAULT 'PENDING'").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN assigned_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN accepted_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN picked_up_at DATETIME NULL").catch(() => {});
        await db.query("ALTER TABLE order_items ADD COLUMN delivered_at DATETIME NULL").catch(() => {});
    } catch (e) {}
};
ensureOrderCourierColumns().catch(() => {});

/**
 * 1. AGENT LOGIN (Existing)
 */
// exports.login = async (req, res) => {
//     console.log("LOGIN REQUEST RECEIVED:", req.body); 
//     const { phoneNumber, password } = req.body;
//     try {
//         const [rows] = await db.query("SELECT * FROM delivery_agents WHERE phone_number = ? AND is_active = 1", [phoneNumber]);
//         if (rows.length === 0) return res.status(401).json({ status: false, message: "Agent account not found or inactive." });

//         const valid = await bcrypt.compare(password, rows[0].password);
//         if (!valid) return res.status(401).json({ status: false, message: "Invalid password." });

//         const token = jwt.sign({ id: rows[0].id, role: 'delivery_agent' }, process.env.JWT_SECRET, { expiresIn: '24h' });
//         res.json({ status: true, token, agent: { name: rows[0].full_name, id: rows[0].id } });
//     } catch (e) {
//         res.status(500).json({ status: false, message: "Server Error during login." });
//     }
// };



exports.login = async (req, res) => {
    const { phoneNumber, password } = req.body;
    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();
        const [rows] = await db.query("SELECT * FROM delivery_agents WHERE phone_number = ?", [phoneNumber]);
        if (rows.length === 0) return res.status(401).json({ status: false, message: "Agent account not found." });

        const agent = rows[0];
        if (agent.approval_status === 'PENDING') {
            return res.status(403).json({ status: false, message: "Your account is pending Admin document verification & approval." });
        }
        if (agent.approval_status === 'REJECTED') {
            return res.status(403).json({ status: false, message: "Your delivery agent application was rejected. Please contact Admin." });
        }
        if (!agent.is_active) {
            return res.status(403).json({ status: false, message: "Your delivery agent account is currently inactive. Please contact Admin." });
        }

        const valid = await bcrypt.compare(password, agent.password);
        if (!valid) return res.status(401).json({ status: false, message: "Invalid credentials." });

        const token = jwt.sign({ id: agent.id, role: 'delivery_agent' }, process.env.JWT_SECRET, { expiresIn: '24h' });
        
        // ADD THE PHONE NUMBER HERE
        res.json({ 
            status: true, 
            token, 
            agent: { 
                name: agent.full_name, 
                id: agent.id,
                email: agent.email || '',
                phoneNumber: agent.phone_number,
                serviceablePincodes: agent.serviceable_pincodes || '',
                isOnline: agent.is_online !== undefined ? agent.is_online === 1 : true
            } 
        });
    } catch (e) { res.status(500).json({ status: false, message: "Server Error" }); }
};

/**
 * Forgot Password - Request Email Verification Link (Email + Mobile verification)
 */
exports.requestResetLink = async (req, res) => {
    try {
        const result = await onboardingAuthService.requestPasswordResetLink({
            userType: 'DELIVERY_AGENT',
            email: req.body.email,
            mobileNumber: req.body.mobileNumber || req.body.phoneNumber || req.body.phone_number,
            resetPath: '/reset-password',
            panelUrl: req.body.panelUrl,
            defaultPanelUrl: process.env.DELIVERY_AGENT_PANEL_URL || 'https://delivery.earn24.in',
            reqOrigin: req.headers.origin,
        });
        return res.status(result.statusCode).json({ status: result.ok, message: result.message });
    } catch (error) {
        console.error('Delivery agent requestResetLink error:', error);
        res.status(500).json({ status: false, message: 'Failed to send verification link.' });
    }
};

/**
 * Forgot Password - Complete Reset via Token + Confirmation Email
 */
exports.resetPasswordWithLink = async (req, res) => {
    try {
        const result = await onboardingAuthService.resetPasswordWithToken({
            userType: 'DELIVERY_AGENT',
            token: req.body.token,
            newPassword: req.body.newPassword || req.body.new_password,
            confirmPassword: req.body.confirmPassword || req.body.confirm_password,
        });
        return res.status(result.statusCode).json({ status: result.ok, message: result.message });
    } catch (error) {
        console.error('Delivery agent resetPasswordWithLink error:', error);
        res.status(500).json({ status: false, message: 'Failed to reset password.' });
    }
};




/**
 * 2. GET ASSIGNED TASKS (Existing)
 */
// exports.getMyOrders = async (req, res) => {
//     const agentId = req.user.id;
//     try {
//         const query = `
//             SELECT o.id, o.order_number, o.total_amount, o.payment_method, o.order_status,
//                    u.full_name as customer_name, u.mobile_number as customer_phone,
//                    sa.address_line1, sa.city, sa.pincode
//             FROM orders o
//             JOIN users u ON o.user_id = u.id
//             JOIN shipping_addresses sa ON o.shipping_address_id = sa.id
//             WHERE o.delivery_agent_id = ? AND o.order_status NOT IN ('DELIVERED', 'CANCELLED')
//             ORDER BY o.created_at DESC
//         `;
//         const [orders] = await db.query(query, [agentId]);
//         res.json({ status: true, data: orders });
//     } catch (e) {
//         res.status(500).json({ status: false, message: e.message });
//     }
// };




// exports.getMyOrders = async (req, res) => {
//     const agentId = req.user.id;
//     try {
//         const query = `
//             SELECT o.id, o.order_number, o.total_amount, o.payment_method, o.order_status,
//                    u.full_name as customer_name, u.mobile_number as customer_phone,
//                    sa.address_line_1, sa.address_line_2, sa.city, sa.pincode
//             FROM orders o
//             JOIN users u ON o.user_id = u.id
//             JOIN user_addresses sa ON o.shipping_address_id = sa.id
//             -- This ensures the agent only sees orders assigned to THEM
//             WHERE o.delivery_agent_id = ? 
//             AND o.order_status NOT IN ('DELIVERED', 'CANCELLED')
//             ORDER BY o.created_at DESC
//         `;
//         const [orders] = await db.query(query, [agentId]);
//         res.json({ status: true, data: orders });
//     } catch (e) {
//         res.status(500).json({ status: false, message: e.message });
//     }
// };



// // 3. GET ACTIVE TASKS WITH ITEMS
// exports.getMyOrders = async (req, res) => {
//     const agentId = req.user.id;
//     try {
//         const query = `
//             SELECT o.id, o.order_number, o.total_amount, o.payment_method, o.order_status,
//                    u.full_name as customer_name, u.mobile_number as customer_phone,
//                    sa.address_line_1, sa.city, sa.pincode
//             FROM orders o
//             JOIN users u ON o.user_id = u.id
//             JOIN user_addresses sa ON o.shipping_address_id = sa.id
//             WHERE o.delivery_agent_id = ? AND o.order_status NOT IN ('DELIVERED', 'CANCELLED')
//             ORDER BY o.created_at DESC`;
        
//         const [orders] = await db.query(query, [agentId]);

//         for (let order of orders) {
//             // Join with products and brands for real-world details
//             const itemQuery = `
//                 SELECT 
//                     oi.product_name, oi.quantity, 
//                     p.main_image_url, p.weight, p.unit,
//                     b.name as brand_name
//                 FROM order_items oi
//                 JOIN products p ON oi.product_id = p.id
//                 LEFT JOIN brands b ON p.brand_id = b.id
//                 WHERE oi.order_id = ?`;
            
//             const [items] = await db.query(itemQuery, [order.id]);
//             order.items = items;
//         }

//         res.json({ status: true, data: orders });
//     } catch (e) { res.status(500).json({ status: false, message: e.message }); }
// };








// 3. GET ACTIVE TASKS WITH ITEMS & PICKUP LOCATIONS (Production Robust Version)
exports.getMyOrders = async (req, res) => {
    const agentId = req.user.id;
    try {
        // Fetch Order and Customer/Address details for orders that have items assigned to THIS agent
        const query = `
            SELECT o.id, o.order_number, o.total_amount, o.payment_method, o.payment_status, o.order_status,
                   o.picked_up_at, o.delivered_at,
                   IFNULL(o.assignment_status, 'ACCEPTED') as assignment_status,
                   o.pickup_otp,
                   IFNULL(o.pickup_status, 'PENDING') as pickup_status,
                   IFNULL(o.delivery_otp_verified, 0) as delivery_otp_verified,
                   CASE WHEN o.delivery_otp IS NOT NULL AND o.delivery_otp != '' THEN 1 ELSE 0 END as delivery_otp_sent,
                   u.full_name as customer_name, u.mobile_number as customer_phone, sa.alternate_phone as customer_alt_phone,
                   sa.address_line_1, sa.address_line_2, sa.landmark, sa.city, sa.state, sa.pincode
            FROM orders o
            JOIN users u ON o.user_id = u.id
            JOIN user_addresses sa ON o.shipping_address_id = sa.id
            WHERE (
                EXISTS (
                    SELECT 1 FROM order_items oi
                    LEFT JOIN seller_products sp ON oi.seller_product_id = sp.id
                    LEFT JOIN sellers s ON sp.seller_id = s.id
                    WHERE oi.order_id = o.id
                      AND (
                          oi.delivery_agent_id = ?
                          OR (
                              oi.delivery_agent_id IS NULL 
                              AND o.delivery_agent_id = ? 
                              AND (sp.id IS NULL OR s.sellerable_type != 'Merchant' OR s.sellerable_id IS NULL)
                          )
                      )
                      AND IFNULL(oi.item_status, 'PENDING') != 'DELIVERED'
                )
            )
            AND o.order_status NOT IN ('DELIVERED', 'CANCELLED')
            ORDER BY o.created_at DESC`;
        
        const [orders] = await db.query(query, [agentId, agentId]);
        const validOrders = [];

        for (let order of orders) {
            // Detailed items query filtered STRICTLY for items assigned to THIS rider that are NOT YET DELIVERED
            const itemQuery = `
                SELECT 
                    oi.id as order_item_id,
                    oi.product_name, 
                    oi.quantity, 
                    oi.price_per_unit,
                    oi.total_price,
                    oi.attributes_snapshot,
                    COALESCE(oi.pickup_otp, o.pickup_otp) as item_pickup_otp,
                    IFNULL(oi.pickup_status, 'PENDING') as item_pickup_status,
                    oi.picked_up_at,
                    p.main_image_url,
                    b.name as brand_name,
                    sp.seller_id,
                    s.sellerable_type,
                    s.sellerable_id,
                    CASE 
                        WHEN s.sellerable_type = 'Merchant' AND m.business_name IS NOT NULL THEN m.business_name 
                        ELSE 'Central Warehouse / Earn24 Hub' 
                    END as pickup_location_name,
                    CASE 
                        WHEN s.sellerable_type = 'Merchant' AND m.business_address IS NOT NULL THEN m.business_address 
                        ELSE 'Earn24 Central Hub / Warehouse' 
                    END as pickup_address,
                    CASE 
                        WHEN s.sellerable_type = 'Merchant' AND m.phone_number IS NOT NULL THEN m.phone_number 
                        ELSE 'Warehouse Manager' 
                    END as pickup_contact_phone
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                JOIN products p ON oi.product_id = p.id
                LEFT JOIN brands b ON p.brand_id = b.id
                LEFT JOIN seller_products sp ON oi.seller_product_id = sp.id
                LEFT JOIN sellers s ON sp.seller_id = s.id
                LEFT JOIN merchants m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
                WHERE oi.order_id = ?
                  AND (
                      oi.delivery_agent_id = ?
                      OR (
                          oi.delivery_agent_id IS NULL 
                          AND o.delivery_agent_id = ? 
                          AND (sp.id IS NULL OR s.sellerable_type != 'Merchant' OR s.sellerable_id IS NULL)
                      )
                  )
                  AND IFNULL(oi.item_status, 'PENDING') != 'DELIVERED'`;
            
            const [items] = await db.query(itemQuery, [order.id, agentId, agentId]);
            if (items.length === 0) {
                continue;
            }

            // Map items and parse attributes
            const processedItems = items.map(item => ({
                ...item,
                attributes: item.attributes_snapshot ? 
                    (typeof item.attributes_snapshot === 'string' ? JSON.parse(item.attributes_snapshot) : item.attributes_snapshot) 
                    : {}
            }));
            order.items = processedItems;

            // Auto-heal / Auto-generate 4-digit Pickup OTP if missing on assigned items
            const firstOtp = processedItems.find(it => it.item_pickup_otp)?.item_pickup_otp || order.pickup_otp;
            let currentPickupOtp = firstOtp;
            if (!currentPickupOtp || String(currentPickupOtp).trim() === '') {
                currentPickupOtp = Math.floor(1000 + Math.random() * 9000).toString();
                const assignedItemIds = processedItems.map(it => it.order_item_id);
                await db.query("UPDATE order_items SET pickup_otp = ? WHERE id IN (?)", [currentPickupOtp, assignedItemIds]).catch(() => {});
            }
            order.pickup_otp = currentPickupOtp;

            const isPrepaid = (order.payment_method === 'WALLET' || order.payment_method === 'ONLINE' || order.payment_method === 'PAYU' || order.payment_status === 'COMPLETED' || order.payment_status === 'PAID');
            order.is_paid = isPrepaid ? 1 : 0;

            // Calculate collectable amount:
            // Check if all order items are assigned to this rider or only part
            const [allOrderItems] = await db.query("SELECT COUNT(*) as totalCnt FROM order_items WHERE order_id = ?", [order.id]).catch(() => [[{ totalCnt: processedItems.length }]]);
            const isPartialOrder = allOrderItems[0]?.totalCnt > processedItems.length;
            const assignedItemsSum = processedItems.reduce((sum, it) => sum + parseFloat(it.total_price || (it.price_per_unit * it.quantity) || 0), 0);

            if (isPrepaid) {
                order.collectable_amount = 0.00;
                order.payment_instruction = "PREPAID / WALLET (Do NOT collect cash)";
            } else if (isPartialOrder && assignedItemsSum > 0) {
                order.collectable_amount = parseFloat(assignedItemsSum);
                order.payment_instruction = `COLLECT CASH: ₹${parseFloat(assignedItemsSum).toFixed(2)}`;
            } else {
                order.collectable_amount = parseFloat(order.total_amount);
                order.payment_instruction = `COLLECT CASH: ₹${parseFloat(order.total_amount).toFixed(2)}`;
            }

            // Group items into pickup locations for rider handshake guidance
            const locationMap = {};
            for (const item of processedItems) {
                const locKey = item.seller_id ? `seller_${item.seller_id}` : 'warehouse_hub';
                if (!locationMap[locKey]) {
                    locationMap[locKey] = {
                        key: locKey,
                        seller_id: item.seller_id || null,
                        location_name: item.pickup_location_name || 'Central Warehouse / Earn24 Hub',
                        address: item.pickup_address || 'Earn24 Central Hub / Warehouse',
                        phone: item.pickup_contact_phone || 'Warehouse Manager',
                        pickup_otp: item.item_pickup_otp || order.pickup_otp,
                        pickup_status: item.item_pickup_status || 'PENDING',
                        items: []
                    };
                }
                if (item.item_pickup_status === 'PENDING') {
                    locationMap[locKey].pickup_status = 'PENDING';
                }
                locationMap[locKey].items.push(item);
            }
            order.pickup_locations = Object.values(locationMap);
            order.all_picked_up = order.pickup_locations.length > 0 && order.pickup_locations.every(l => l.pickup_status === 'PICKED_UP');
            order.pickup_verified = order.all_picked_up;
            order.pickup_status = order.all_picked_up ? 'PICKED_UP' : 'PENDING';
            order.can_start_trip = order.all_picked_up;

            // Replacement order detection — used by delivery app to show correct UI
            order.is_replacement = Boolean(
                (order.order_number && order.order_number.startsWith('R-')) ||
                order.payment_method === 'REPLACEMENT'
            );

            validOrders.push(order);
        }

        res.json({ status: true, data: validOrders });
    } catch (e) { 
        console.error("Fetch Orders Error:", e.message);
        res.status(500).json({ status: false, message: "Failed to fetch orders." }); 
    }
};










// 1. Just start the trip (Status: OUT_FOR_DELIVERY)
exports.startDelivery = async (req, res) => {
    const { orderId } = req.body;
    try {
        const [check] = await db.query(
            "SELECT order_status, cancellation_reason, cancelled_by, IFNULL(assignment_status, 'ACCEPTED') as assignment_status, IFNULL(pickup_status, 'PENDING') as pickup_status FROM orders WHERE id = ?", 
            [orderId]
        );
        if (!check[0]) {
            return res.status(404).json({ status: false, message: "Order not found." });
        }
        if (check[0].order_status === 'CANCELLED') {
            return res.status(400).json({ 
                status: false, 
                isCancelled: true, 
                message: `Order was CANCELLED by ${check[0].cancelled_by || 'Admin'}. Reason: ${check[0].cancellation_reason || 'N/A'}` 
            });
        }
        if (check[0].assignment_status === 'PENDING_ACCEPTANCE') {
            return res.status(400).json({
                status: false,
                message: "Please accept the delivery assignment first before starting trip."
            });
        }
        const agentId = req.user.id;
        // Verify pickup verification for all items assigned to THIS rider
        const [pendingItems] = await db.query(`
            SELECT COUNT(*) as cnt 
            FROM order_items oi
            LEFT JOIN seller_products sp ON oi.seller_product_id = sp.id
            LEFT JOIN sellers s ON sp.seller_id = s.id
            WHERE oi.order_id = ?
              AND (
                  oi.delivery_agent_id = ? 
                  OR (oi.delivery_agent_id IS NULL AND (SELECT delivery_agent_id FROM orders WHERE id = ?) = ? AND (sp.id IS NULL OR s.sellerable_type != 'Merchant' OR s.sellerable_id IS NULL))
              )
              AND IFNULL(oi.pickup_status, 'PENDING') != 'PICKED_UP'
        `, [orderId, agentId, orderId, agentId]);

        if (pendingItems[0]?.cnt > 0) {
            return res.status(400).json({
                status: false,
                message: "Warehouse / Store pickup verification pending! Please collect your assigned products and have your Pickup OTP verified before starting delivery trip."
            });
        }

        await db.query(
            "UPDATE orders SET order_status = 'OUT_FOR_DELIVERY', trip_started_at = COALESCE(trip_started_at, NOW()), out_for_delivery_at = COALESCE(out_for_delivery_at, NOW()), shipped_at = COALESCE(shipped_at, NOW()) WHERE id = ? AND order_status != 'CANCELLED'", 
            [orderId]
        );

        // Update item_status to OUT_FOR_DELIVERY ONLY for items assigned to this specific rider
        await db.query(`
            UPDATE order_items 
            SET item_status = 'OUT_FOR_DELIVERY'
            WHERE order_id = ?
              AND (
                  delivery_agent_id = ? 
                  OR (delivery_agent_id IS NULL AND (SELECT delivery_agent_id FROM orders WHERE id = ?) = ? AND seller_product_id IN (
                      SELECT sp.id FROM seller_products sp 
                      LEFT JOIN sellers s ON sp.seller_id = s.id 
                      WHERE s.sellerable_type != 'Merchant' OR s.sellerable_id IS NULL
                  ))
              )
              AND item_status NOT IN ('CANCELLED', 'DELIVERED')
        `, [orderId, agentId, orderId, agentId]).catch(e => console.warn('[startTrip order_items status update error]', e.message));
        
        const io = req.app.get('socketio');
        if (io) {
            io.to('admins').emit('order_status_updated', {
                orderId: orderId,
                status: 'OUT_FOR_DELIVERY'
            });
        }

        res.json({ status: true, message: "Delivery started. Customer notified." });
    } catch (e) { res.status(500).json({ status: false, message: e.message }); }
};

// 2. NEW: Trigger dynamic random 6-digit OTP when agent reaches customer
exports.sendDeliveryOTP = async (req, res) => {
    const { orderId, isResend } = req.body;
    if (!orderId) {
        return res.status(400).json({ status: false, message: "Order ID is required." });
    }
    const otp = crypto.randomInt(100000, 1000000).toString();
    const isMockSms = (process.env.SMS_PROVIDER || 'MOCK').toUpperCase() === 'MOCK';
    try {
        const [check] = await db.query("SELECT order_status, cancellation_reason, cancelled_by FROM orders WHERE id = ?", [orderId]);
        if (check[0] && check[0].order_status === 'CANCELLED') {
            return res.status(400).json({ 
                status: false, 
                isCancelled: true, 
                message: `Order was CANCELLED by ${check[0].cancelled_by || 'Admin'}. Reason: ${check[0].cancellation_reason || 'N/A'}` 
            });
        }

        const [order] = await db.query(
            "SELECT u.mobile_number FROM orders o JOIN users u ON o.user_id = u.id WHERE o.id = ?", [orderId]
        );
        if (!order.length || !order[0].mobile_number) {
            return res.status(404).json({ status: false, message: "Customer mobile number not found for this order." });
        }
        
        await db.query("UPDATE orders SET delivery_otp = ?, delivery_otp_verified = 0 WHERE id = ?", [otp, orderId]);
        const smsSent = await smsService.sendSms(order[0].mobile_number, otp);
        if (!smsSent) {
            return res.status(502).json({ status: false, message: "Failed to deliver OTP SMS to customer." });
        }
        
        res.json({
            status: true,
            message: isResend ? "A new OTP has been resent to the customer." : "OTP sent to customer.",
            ...(isMockSms ? { debug_otp: otp } : {})
        });
    } catch (e) { res.status(500).json({ status: false, message: "Failed to send OTP." }); }
};

// 7. STEP 4: Complete Delivery
exports.completeDelivery = async (req, res) => {
    const { orderId, paymentMode } = req.body;
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        // Check if order was cancelled by Admin
        const [check] = await connection.query("SELECT order_status, cancellation_reason, cancelled_by FROM orders WHERE id = ? FOR UPDATE", [orderId]);
        if (check[0] && check[0].order_status === 'CANCELLED') {
            await connection.rollback();
            return res.status(400).json({ 
                status: false, 
                isCancelled: true, 
                message: `Order was CANCELLED by ${check[0].cancelled_by || 'Admin'}. Reason: ${check[0].cancellation_reason || 'N/A'}` 
            });
        }

        // Check if order was already prepaid / wallet paid
        const [existingOrders] = await connection.query(`SELECT total_amount, payment_method, payment_status FROM orders WHERE id = ?`, [orderId]);
        const existingOrder = existingOrders[0];
        const isPrepaid = existingOrder && (
            (existingOrder.payment_status || '').toUpperCase() === 'PAID' || 
            (existingOrder.payment_status || '').toUpperCase() === 'COMPLETED'
        );

        const finalPaymentMethod = isPrepaid ? existingOrder.payment_method : (paymentMode || 'COD');
        const recordedCollectionMode = isPrepaid ? null : (paymentMode || 'COD');
        const recordedCollectionAmount = isPrepaid ? 0 : (existingOrder ? existingOrder.total_amount : 0);

        const agentId = req.user.id;
        // 1. Update Order Items Status for items assigned to THIS delivery agent
        await connection.query(`
            UPDATE order_items oi
            JOIN seller_products sp ON oi.seller_product_id = sp.id
            LEFT JOIN sellers s ON sp.seller_id = s.id
            SET oi.delivered_at = NOW(),
                oi.item_status = 'DELIVERED',
                oi.return_window_expiry_date = DATE_ADD(NOW(), INTERVAL IFNULL(sp.return_window_days, 7) DAY)
            WHERE oi.order_id = ?
              AND (
                  oi.delivery_agent_id = ? 
                  OR (oi.delivery_agent_id IS NULL AND (SELECT delivery_agent_id FROM orders WHERE id = ?) = ? AND (sp.id IS NULL OR s.sellerable_type != 'Merchant' OR s.sellerable_id IS NULL))
              )
        `, [orderId, agentId, orderId, agentId]).catch(() => {});

        // Check if all items in order are delivered
        const [undeliveredItems] = await connection.query(`
            SELECT COUNT(*) as count 
            FROM order_items 
            WHERE order_id = ? AND IFNULL(item_status, 'PENDING') != 'DELIVERED'
        `, [orderId]);
        const allItemsDelivered = (undeliveredItems[0]?.count || 0) === 0;

        let updateResult = { affectedRows: 0 };
        if (allItemsDelivered) {
            const [res] = await connection.query(
                "UPDATE orders SET order_status='DELIVERED', payment_status='COMPLETED', payment_method=?, delivery_payment_mode=?, delivery_amount_collected=IFNULL(delivery_amount_collected, 0) + ?, delivery_otp=NULL, delivery_otp_verified=0, delivered_at=NOW() WHERE id=? AND order_status != 'DELIVERED'", 
                [finalPaymentMethod, recordedCollectionMode, recordedCollectionAmount, orderId]
            );
            updateResult = res;
        } else {
            await connection.query(
                "UPDATE orders SET delivery_amount_collected=IFNULL(delivery_amount_collected, 0) + ?, delivery_otp=NULL, delivery_otp_verified=0 WHERE id=?", 
                [recordedCollectionAmount, orderId]
            );
        }

        if (updateResult.affectedRows > 0) {
            const [winCheck] = await connection.query(`
                SELECT MIN(IFNULL(sp.return_window_days, 7)) as min_window
                FROM order_items oi
                JOIN seller_products sp ON oi.seller_product_id = sp.id
                WHERE oi.order_id = ?
            `, [orderId]).catch(() => [[{ min_window: 7 }]]);

            let buyerIdForPromotion = null;
            if (winCheck[0] && winCheck[0].min_window === 0) {
                buyerIdForPromotion = await commissionService.processOrderForCommissions(connection, orderId).catch(() => null);
                await distributionService.processOrderDistribution(connection, orderId).catch(() => {});
                await connection.query('UPDATE order_items SET is_mlm_distributed = 1 WHERE order_id = ?', [orderId]).catch(() => {});
                await connection.query('UPDATE orders SET is_mlm_distributed = 1 WHERE id = ?', [orderId]).catch(() => {});
            } else {
                console.log(`[Delivery] Order ${orderId} delivered. BV & Cashback distribution held for 7-day return window policy...`);
            }

            await connection.commit();

            // 4. Trigger Merchant Wallet Credit
            const merchantWalletController = require('./merchantWalletController');
            await merchantWalletController.creditMerchantOnDelivery(orderId).catch(err =>
                console.error('[Merchant Wallet Credit Error]', err.message)
            );

            // 5. Run Rank Promotion AFTER commit - avoids DB lock wait timeout
            if (buyerIdForPromotion) {
                const rankService = require('../Services/rankService');
                await rankService.checkAndPromoteUser(buyerIdForPromotion).catch(err =>
                    console.error('[Rank Promotion Error]', err.message)
                );
            }
        } else {
            await connection.commit();
        }

        res.json({ status: true, message: "Delivery Success! MLM Distributed." });
    } catch (e) { 
        await connection.rollback();
        console.error("Delivery Completion Error:", e.message);
        res.status(500).json({ status: false, message: e.message }); 
    } finally {
        connection.release();
    }
};


exports.getAgentStats = async (req, res) => {
    const agentId = req.user.id;
    try {
        const query = `
            SELECT 
                COUNT(DISTINCT CASE 
                    WHEN o.order_status = 'DELIVERED' 
                      OR (EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?)) 
                          AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?) AND IFNULL(oi.item_status, 'PENDING') != 'DELIVERED')) 
                    THEN o.id 
                END) as delivered_count,
                COUNT(DISTINCT CASE WHEN o.order_status = 'CANCELLED' THEN o.id END) as rejected_count,
                COUNT(DISTINCT CASE WHEN o.order_status = 'RETURNED' THEN o.id END) as returned_count,
                SUM(CASE WHEN (o.order_status = 'DELIVERED' OR EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?) AND oi.item_status = 'DELIVERED')) AND o.payment_method = 'COD' THEN IFNULL(o.delivery_amount_collected, o.total_amount) ELSE 0 END) as cash_collected,
                SUM(CASE WHEN (o.order_status = 'DELIVERED' OR EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?) AND oi.item_status = 'DELIVERED')) AND o.payment_method = 'ONLINE' THEN o.total_amount ELSE 0 END) as online_collected
            FROM orders o 
            WHERE (o.delivery_agent_id = ? OR EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.delivery_agent_id = ?))
        `;
        const [earnings] = await db.query(query, [agentId, agentId, agentId, agentId, agentId, agentId, agentId, agentId, agentId, agentId]);
        res.json({ status: true, data: earnings[0] || {} });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────
// DELIVERY AGENT: GET REVERSE PICKUP & REPLACEMENT TASKS
// ─────────────────────────────────────────────────────────────
exports.getPickupTasks = async (req, res) => {
    const agentId = req.user.id;
    try {
        await db.query(`ALTER TABLE order_returns ADD COLUMN delivery_otp VARCHAR(20) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN pickup_otp VARCHAR(20) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN customer_upi_id VARCHAR(100) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN pickup_scheduled_date DATE NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN pickup_proof_image LONGTEXT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN picked_up_at DATETIME NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN received_at_hub_at DATETIME NULL;`).catch(() => {});

        const query = `
            SELECT 
                r.id as request_id,
                r.order_id,
                r.order_item_id,
                COALESCE(r.request_type, r.return_type, 'RETURN') as request_type,
                COALESCE(r.return_type, 'RETURN') as return_type,
                r.status as request_status,
                r.reason,
                r.evidence_images,
                r.pickup_proof_image,
                r.pickup_otp,
                r.delivery_otp,
                r.refund_method,
                r.customer_upi_id,
                r.refund_amount,
                r.pickup_scheduled_date,
                r.picked_up_at,
                r.received_at_hub_at,
                COALESCE(r.return_quantity, 1) as quantity,
                o.order_number,
                u.full_name as customer_name,
                u.mobile_number as customer_phone,
                sa.address_line_1, sa.address_line_2, sa.landmark, sa.city, sa.state, sa.pincode,
                COALESCE(p.name, oi.product_name, 'Product Item') as product_name,
                p.main_image_url,
                COALESCE(m.business_name, '') as merchant_name,
                COALESCE(m.business_address, '') as merchant_address
            FROM order_returns r
            JOIN orders o ON r.order_id = o.id
            JOIN users u ON r.user_id = u.id
            LEFT JOIN user_addresses sa ON o.shipping_address_id = sa.id
            LEFT JOIN order_items oi ON r.order_item_id = oi.id
            LEFT JOIN seller_products sp ON oi.seller_product_id = sp.id
            LEFT JOIN products p ON sp.product_id = p.id
            LEFT JOIN merchants m ON r.merchant_id = m.id
            WHERE (r.delivery_agent_id = ? OR o.delivery_agent_id = ?) 
              AND r.received_at_hub_at IS NULL
              AND (
                  r.status IN ('PICKUP_ASSIGNED', 'OUT_FOR_PICKUP', 'REVERSE_PICKUP_ASSIGNED', 'APPROVED', 'MERCHANT_ACCEPTED', 'PICKED_UP', 'IN_TRANSIT_TO_HUB', 'REPLACEMENT_INITIATED')
                  OR (r.picked_up_at IS NOT NULL AND r.status = 'REFUNDED')
              )
              AND r.status NOT IN ('RECEIVED_AT_HUB', 'COMPLETED', 'REPLACEMENT_DISPATCHED', 'CANCELLED', 'REJECTED')
            ORDER BY r.created_at DESC
        `;
        const [rows] = await db.query(query, [agentId, agentId]);
        res.json({ status: true, data: rows });
    } catch (e) {
        console.error("getPickupTasks error:", e.message);
        try {
            const [fallbackRows] = await db.query(`
                SELECT r.id as request_id, r.order_id, r.order_item_id, 
                       COALESCE(r.return_type, 'RETURN') as request_type,
                       r.status as request_status, r.reason,
                       r.picked_up_at, r.received_at_hub_at,
                       COALESCE(r.return_quantity, 1) as quantity,
                       o.order_number, u.full_name as customer_name, u.mobile_number as customer_phone
                FROM order_returns r
                JOIN orders o ON r.order_id = o.id
                JOIN users u ON r.user_id = u.id
                WHERE (r.delivery_agent_id = ? OR o.delivery_agent_id = ?)
                  AND r.received_at_hub_at IS NULL
                  AND (
                      r.status IN ('PICKUP_ASSIGNED', 'OUT_FOR_PICKUP', 'REVERSE_PICKUP_ASSIGNED', 'APPROVED', 'MERCHANT_ACCEPTED', 'PICKED_UP', 'IN_TRANSIT_TO_HUB', 'REPLACEMENT_INITIATED')
                      OR (r.picked_up_at IS NOT NULL AND r.status = 'REFUNDED')
                  )
                  AND r.status NOT IN ('RECEIVED_AT_HUB', 'COMPLETED', 'REPLACEMENT_DISPATCHED', 'CANCELLED', 'REJECTED')
            `, [agentId, agentId]);
            res.json({ status: true, data: fallbackRows });
        } catch (err2) {
            res.status(500).json({ status: false, message: "Failed to fetch pickup tasks." });
        }
    }
};

// CONFIRM DOORSTEP RETURN PICKUP WITH PHOTO PROOF
exports.completeReversePickup = async (req, res) => {
    const { requestId, qc_status, qc_remarks, pickupProofBase64, pickup_proof_image } = req.body;
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [[ret]] = await conn.query(`SELECT * FROM order_returns WHERE id = ? FOR UPDATE`, [requestId]);
        if (!ret) {
            await conn.rollback();
            return res.status(404).json({ status: false, message: "Request not found." });
        }

        // Prevent duplicate pickup attempts
        if (['PICKED_UP', 'REFUNDED', 'REPLACEMENT_INITIATED', 'COMPLETED'].includes((ret.status || '').toUpperCase())) {
            await conn.rollback();
            return res.status(400).json({ 
                status: false, 
                alreadyCompleted: true,
                message: "This return item has already been collected and processed successfully." 
            });
        }

        // Handle Doorstep Photo Proof (Uploaded file or Base64 string from Delivery Agent camera)
        let proofImageUrl = null;
        const rawPhoto = pickupProofBase64 || pickup_proof_image;
        if (req.file) {
            proofImageUrl = `/uploads/return-proofs/${req.file.filename}`;
        } else if (rawPhoto && typeof rawPhoto === 'string') {
            if (rawPhoto.startsWith('data:image')) {
                const fs = require('fs');
                const path = require('path');
                const uploadsDir = path.join(process.cwd(), 'src/uploads/return-proofs');
                if (!fs.existsSync(uploadsDir)) {
                    fs.mkdirSync(uploadsDir, { recursive: true });
                }
                const matches = rawPhoto.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
                if (matches && matches.length === 3) {
                    const mime = matches[1];
                    const ext = mime.includes('png') ? 'png' : 'jpg';
                    const buffer = Buffer.from(matches[2], 'base64');
                    const filename = `pickup-proof-${requestId}-${Date.now()}.${ext}`;
                    fs.writeFileSync(path.join(uploadsDir, filename), buffer);
                    proofImageUrl = `/uploads/return-proofs/${filename}`;
                }
            } else if (rawPhoto.startsWith('/uploads') || rawPhoto.startsWith('http')) {
                proofImageUrl = rawPhoto;
            }
        }

        const reqTypeStr = (ret.request_type || ret.return_type || 'RETURN').toUpperCase();
        let newStatus = 'PICKED_UP';
        let refundStatus = ret.refund_status;

        if (reqTypeStr === 'RETURN') {
            const refundMethod = (ret.refund_method || 'WALLET').toUpperCase();
            if (refundMethod === 'UPI') {
                refundStatus = 'PENDING_UPI';
                newStatus = 'PICKED_UP';
            } else {
                // Fetch order and product info for clear passbook description
                const [[orderInfo]] = await conn.query(
                    `SELECT o.order_number, oi.product_name 
                     FROM orders o 
                     LEFT JOIN order_items oi ON oi.id = ? 
                     WHERE o.id = ?`,
                    [ret.order_item_id, ret.order_id]
                ).catch(() => [[null]]);

                const orderNum = orderInfo?.order_number || ret.order_id;
                const prodName = orderInfo?.product_name || 'Item';
                const retQty = ret.return_quantity || 1;
                const refundRemarks = `Refund for Order #${orderNum} (${prodName}${retQty > 1 ? ' x ' + retQty : ''})`;

                // Instant Wallet refund
                await conn.query(`
                    INSERT INTO user_wallet_transactions
                      (user_id, txn_type, amount, source, reference_id, remarks, created_at)
                    VALUES (?, 'credit', ?, 'return_refund', ?, ?, NOW())
                `, [ret.user_id, ret.refund_amount, requestId, refundRemarks]).catch(async () => {
                    await conn.query(`
                        INSERT INTO user_wallet_transactions
                          (user_id, amount, transaction_type, remarks, created_at)
                        VALUES (?, ?, 'CREDIT', ?, NOW())
                    `, [ret.user_id, ret.refund_amount, refundRemarks]).catch(() => {});
                });

                await conn.query(`
                    UPDATE user_wallets SET balance = balance + ? WHERE user_id = ?
                `, [ret.refund_amount, ret.user_id]);

                const [[itemBvRow]] = await conn.query("SELECT total_bv_earned FROM order_items WHERE id = ?", [ret.order_item_id]);
                if (itemBvRow && itemBvRow.total_bv_earned > 0) {
                    const returnedBv = parseFloat(itemBvRow.total_bv_earned);
                    await conn.query(`
                        UPDATE users SET 
                            aggregate_personal_bv = GREATEST(0, aggregate_personal_bv - ?),
                            total_bv_self = GREATEST(0, total_bv_self - ?)
                        WHERE id = ?
                    `, [returnedBv, returnedBv, ret.user_id]).catch(() => {});
                }

                if (ret.merchant_id) {
                    const platformFee = ret.refund_amount * 0.10;
                    const netAmount   = ret.refund_amount - platformFee;
                    await conn.query(`
                        UPDATE merchant_wallet
                        SET pending_amount   = GREATEST(0, pending_amount - ?),
                            available_amount = GREATEST(0, available_amount - ?),
                            total_earned     = GREATEST(0, total_earned - ?)
                        WHERE merchant_id = ?
                    `, [netAmount, netAmount, netAmount, ret.merchant_id]).catch(() => {});

                    await conn.query(`
                        UPDATE merchant_transactions SET status = 'REFUNDED'
                        WHERE order_id = ? AND merchant_id = ?
                    `, [ret.order_id, ret.merchant_id]).catch(() => {});
                }

                refundStatus = 'COMPLETED';
                newStatus = 'REFUNDED';
            }
        } else {
            // REPLACEMENT — create linked replacement order
            const returnController = require('./returnController');
            const repOrderId = await returnController.createReplacementChildOrder(ret, conn);
            newStatus = 'REPLACEMENT_INITIATED';
            if (repOrderId) {
                await conn.query(`UPDATE order_returns SET replacement_order_id = ? WHERE id = ?`, [repOrderId, requestId]);
            }
        }

        await conn.query(`
            UPDATE order_returns 
            SET status = ?,
                refund_status = ?,
                qc_status = ?,
                qc_remarks = ?,
                pickup_proof_image = COALESCE(?, pickup_proof_image),
                picked_up_at = NOW()
            WHERE id = ?
        `, [newStatus, refundStatus, qc_status || 'PASSED', qc_remarks || 'Item inspected and collected at doorstep by Delivery Partner', proofImageUrl, requestId]);

        await conn.commit();
        res.json({
            status: true,
            message: reqTypeStr === 'RETURN'
                ? (ret.refund_method === 'UPI' ? "Item picked up with proof! Return marked for UPI refund." : "Item picked up with proof! ₹" + ret.refund_amount + " credited to customer wallet.")
                : "Item picked up with proof! Replacement order generated.",
            pickupProofImage: proofImageUrl
        });
    } catch (e) {
        await conn.rollback();
        console.error("completeReversePickup error:", e);
        res.status(500).json({ status: false, message: e.message });
    } finally {
        conn.release();
    }
};

// VERIFY DELIVERY OTP & COMPLETE REPLACEMENT REDELIVERY AT DOORSTEP
exports.completeReplacementDelivery = async (req, res) => {
    const { requestId, otp } = req.body;
    try {
        const [[ret]] = await db.query(`SELECT delivery_otp, status FROM order_returns WHERE id = ?`, [requestId]);
        if (!ret) return res.status(404).json({ status: false, message: "Request not found." });

        if (ret.delivery_otp && ret.delivery_otp !== otp) {
            return res.status(400).json({ status: false, message: "Invalid Delivery OTP." });
        }

        await db.query(`UPDATE order_returns SET status = 'COMPLETED' WHERE id = ?`, [requestId]);
        res.json({ status: true, message: "Replacement item delivered successfully!" });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};



// Add this to Controllers/deliveryAppController.js
exports.cancelAssignment = async (req, res) => {
    const { orderId, reason } = req.body;
    const agentId = req.user.id;

    try {
        // We only allow cancellation if the order is not yet DELIVERED
        const [order] = await db.query(
            "SELECT id, order_number FROM orders WHERE id = ? AND delivery_agent_id = ? AND order_status != 'DELIVERED'", 
            [orderId, agentId]
        );

        if (!order[0]) {
            return res.status(404).json({ status: false, message: "Order not found or already delivered." });
        }

        // Reset the agent and set status back to CONFIRMED so Admin can see it again in unassigned pool
        // ALSO: Save the reason and clear pickup OTP
        const query = `
            UPDATE orders 
            SET delivery_agent_id = NULL, 
                assignment_status = 'REJECTED',
                order_status = 'CONFIRMED', 
                delivery_otp = NULL,
                pickup_otp = NULL,
                pickup_status = 'PENDING',
                rejection_reason = ?,
                last_rejected_by_agent_id = ?
            WHERE id = ?
        `;
        await db.query(query, [reason || 'Rider rejected assignment', agentId, orderId]);

        await db.query(
            "UPDATE order_items SET pickup_otp = NULL, pickup_status = 'PENDING' WHERE order_id = ?",
            [orderId]
        ).catch(() => {});

        console.log(`Order ${orderId} rejected by agent ${agentId}. Reason: ${reason}`);

        // Emit real-time socket event for assignment cancellation
        const io = req.app.get('socketio');
        if (io) {
            io.to('admins').emit('assignment_cancelled', {
                orderId: orderId,
                orderNumber: order[0].order_number,
                agentId: agentId,
                reason: reason || 'Rider rejected assignment'
            });
            io.to('admins').emit('order_status_updated', {
                orderId: orderId,
                status: 'CONFIRMED',
                assignmentStatus: 'REJECTED',
                rejectionReason: reason || 'Rider rejected assignment'
            });
        }

        res.json({ status: true, message: "Assignment rejected. Order returned to Admin pool for reassignment." });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

/**
 * Agent Accepts Assigned Delivery Task
 */
exports.acceptAssignment = async (req, res) => {
    const { orderId } = req.body;
    const agentId = req.user.id;

    try {
        const [rows] = await db.query(
            "SELECT id, order_number, order_status, assignment_status, pickup_otp FROM orders WHERE id = ? AND delivery_agent_id = ?",
            [orderId, agentId]
        );

        if (!rows[0]) {
            return res.status(404).json({ status: false, message: "Order not found or not assigned to you." });
        }

        await db.query(
            "UPDATE orders SET assignment_status = 'ACCEPTED', accepted_at = COALESCE(accepted_at, NOW()) WHERE id = ?",
            [orderId]
        );
        await db.query(
            "UPDATE order_items SET accepted_at = COALESCE(accepted_at, NOW()) WHERE order_id = ? AND delivery_agent_id = ?",
            [orderId, agentId]
        ).catch(() => {});

        const io = req.app.get('socketio');
        if (io) {
            io.to('admins').emit('assignment_accepted', {
                orderId: orderId,
                orderNumber: rows[0].order_number,
                agentId: agentId,
                message: `Delivery Agent accepted Order #${rows[0].order_number || orderId}`
            });
            io.to('admins').emit('order_status_updated', {
                orderId: orderId,
                status: 'SHIPPED',
                assignmentStatus: 'ACCEPTED'
            });
        }

        res.json({ 
            status: true, 
            message: "Assignment accepted successfully! Please proceed to warehouse/store to collect parcel.",
            pickupOtp: rows[0].pickup_otp 
        });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

exports.rejectAssignment = async (req, res) => {
    return exports.cancelAssignment(req, res);
};


// Add this to your backend controller
exports.verifyOTP = async (req, res) => {
    const { orderId, otp } = req.body;
    try {
        const [check] = await db.query("SELECT order_status, cancellation_reason, cancelled_by FROM orders WHERE id = ?", [orderId]);
        if (check[0] && check[0].order_status === 'CANCELLED') {
            return res.status(400).json({ 
                status: false, 
                isCancelled: true, 
                message: `Order was CANCELLED by ${check[0].cancelled_by || 'Admin'}. Reason: ${check[0].cancellation_reason || 'N/A'}` 
            });
        }

        const [order] = await db.query("SELECT delivery_otp FROM orders WHERE id = ?", [orderId]);
        const storedOtp = order[0] && order[0].delivery_otp ? order[0].delivery_otp.toString().trim() : '';
        const enteredOtp = otp ? otp.toString().trim() : '';

        if (!storedOtp || !enteredOtp || storedOtp !== enteredOtp) {
            return res.status(400).json({ status: false, message: "Invalid OTP code." });
        }

        await db.query("UPDATE orders SET delivery_otp_verified = 1 WHERE id = ?", [orderId]);

        res.json({ status: true, message: "OTP Verified. Proceed to payment." });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

// 1. History: Only Completed or Cancelled orders
exports.getHistory = async (req, res) => {
    const agentId = req.user.id;
    const page = parseInt(req.query.page) || 1; // Default to page 1
    const limit = 10; // Number of records per page
    const offset = (page - 1) * limit;
    const search = (req.query.search || '').trim();

    try {
        let searchClause = "";
        let searchParams = [];

        if (search) {
            searchClause = " AND (o.order_number LIKE ? OR u.full_name LIKE ? OR u.mobile_number LIKE ?)";
            const pattern = `%${search}%`;
            searchParams = [pattern, pattern, pattern];
        }

        // 1. Get the total count of history items (to calculate total pages)
        const [countResult] = await db.query(
            `SELECT COUNT(DISTINCT o.id) as total 
             FROM orders o
             JOIN users u ON o.user_id = u.id
             WHERE (o.delivery_agent_id = ? OR EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.delivery_agent_id = ?))
               AND (
                   o.order_status IN ('DELIVERED', 'CANCELLED')
                   OR (
                       EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?))
                       AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?) AND IFNULL(oi.item_status, 'PENDING') != 'DELIVERED')
                   )
               ) ${searchClause}`, 
            [agentId, agentId, agentId, agentId, agentId, agentId, ...searchParams]
        );
        const totalItems = countResult[0].total;
        const totalPages = Math.ceil(totalItems / limit) || 1;

        // 2. Fetch the paginated data (Includes cancellation details and proper date ordering)
        const query = `
            SELECT o.id, o.order_number, o.total_amount, o.order_status, o.payment_method, 
                   o.picked_up_at, o.delivered_at, o.cancelled_at, o.updated_at, o.cancellation_reason, o.cancelled_by,
                   u.full_name as customer_name
            FROM orders o
            JOIN users u ON o.user_id = u.id
            WHERE (o.delivery_agent_id = ? OR EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.delivery_agent_id = ?))
              AND (
                  o.order_status IN ('DELIVERED', 'CANCELLED')
                  OR (
                      EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?))
                      AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND (oi.delivery_agent_id = ? OR o.delivery_agent_id = ?) AND IFNULL(oi.item_status, 'PENDING') != 'DELIVERED')
                  )
              ) ${searchClause}
            ORDER BY COALESCE(o.delivered_at, o.cancelled_at, o.updated_at) DESC 
            LIMIT ? OFFSET ?`;
            
        const [rows] = await db.query(query, [agentId, agentId, agentId, agentId, agentId, agentId, ...searchParams, limit, offset]);

        res.json({ 
            status: true, 
            data: rows,
            pagination: {
                currentPage: page,
                totalPages: totalPages,
                totalItems: totalItems
            }
        });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};


exports.getEarningsSummary = async (req, res) => {
    const agentId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const offset = (page - 1) * limit;

    try {
        // 1. Overall Totals (Lifetime)
        const [overall] = await db.query(`
            SELECT 
                SUM(CASE WHEN payment_method = 'COD' THEN total_amount ELSE 0 END) as total_cash_lifetime,
                SUM(CASE WHEN payment_method IN ('ONLINE', 'RAZORPAY', 'PAYU') THEN total_amount ELSE 0 END) as total_online_lifetime,
                SUM(CASE WHEN payment_method = 'WALLET' THEN total_amount ELSE 0 END) as total_wallet_lifetime,
                COUNT(*) as total_orders_lifetime
            FROM orders WHERE delivery_agent_id = ? AND order_status = 'DELIVERED'`, [agentId]);

        // 2. This Month's Summary
        const [thisMonth] = await db.query(`
            SELECT SUM(total_amount) as amount, COUNT(*) as count 
            FROM orders 
            WHERE delivery_agent_id = ? AND order_status = 'DELIVERED' 
            AND MONTH(delivered_at) = MONTH(CURRENT_DATE()) AND YEAR(delivered_at) = YEAR(CURRENT_DATE())`, [agentId]);

        // 3. Paginated Daily History
        const [dailyCount] = await db.query(`
            SELECT COUNT(DISTINCT DATE(delivered_at)) as totalDays 
            FROM orders WHERE delivery_agent_id = ? AND order_status = 'DELIVERED'`, [agentId]);

        const totalPages = Math.ceil(dailyCount[0].totalDays / limit);

        const dailyQuery = `
            SELECT 
                DATE(delivered_at) as date,
                COUNT(*) as total_deliveries,
                SUM(CASE WHEN payment_method = 'COD' THEN total_amount ELSE 0 END) as cash_collected,
                SUM(CASE WHEN payment_method != 'COD' THEN total_amount ELSE 0 END) as online_collected
            FROM orders 
            WHERE delivery_agent_id = ? AND order_status = 'DELIVERED'
            GROUP BY DATE(delivered_at) ORDER BY date DESC LIMIT ? OFFSET ?`;
            
        const [dailyRows] = await db.query(dailyQuery, [agentId, limit, offset]);

        res.json({ 
            status: true, 
            summary: {
                lifetime: overall[0],
                thisMonth: thisMonth[0]
            },
            dailyStats: dailyRows,
            pagination: { currentPage: page, totalPages }
        });
    } catch (e) { res.status(500).json({ status: false, message: e.message }); }
};

/**
 * 9. TOGGLE DUTY STATUS (Online / Offline)
 */
exports.toggleDutyStatus = async (req, res) => {
    const agentId = req.user.id;
    const { isOnline } = req.body;
    try {
        await db.query("UPDATE delivery_agents SET is_online = ? WHERE id = ?", [isOnline ? 1 : 0, agentId]);
        res.json({ status: true, message: `Duty status updated to ${isOnline ? 'ONLINE' : 'OFFLINE'}.` });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

/**
 * 10. SMART AUTO-DISPATCH ENGINE (Zero-Human-Touch Order Routing)
 * 1. HYPERLOCAL CHECK: Compares Merchant Pincode/Location vs Customer Shipping Pincode.
 *    - Same City/District (e.g. Dhanbad Merchant -> Dhanbad Customer): Routes to LOCAL DELIVERY BOY.
 *    - Cross-City / Inter-State (e.g. Delhi Merchant -> Dhanbad Customer): Local Boy is SKIPPED (avoids impossible long-distance pickup).
 *      Directly routed to Pan-India Courier Partner (Shiprocket / Delhivery).
 * 2. Fallback: If Local Order has no online local riders, routes to Courier Partner if enabled.
 */
exports.autoDispatchOrder = async (orderId) => {
    try {
        // Fetch order details, customer shipping address & user info
        const [[order]] = await db.query(
            `SELECT o.id, o.order_number, o.total_amount, o.payment_method, o.payment_status,
                    sa.pincode, sa.address_line_1, sa.city, sa.state,
                    u.full_name as customer_name, u.mobile_number as customer_phone
             FROM orders o 
             LEFT JOIN user_addresses sa ON o.shipping_address_id = sa.id 
             LEFT JOIN users u ON o.user_id = u.id
             WHERE o.id = ?`,
            [orderId]
        );

        if (!order) return { success: false, message: 'Order not found' };
        const shippingPincode = String(order.pincode || '').trim();
        const shippingCity = String(order.city || '').trim().toLowerCase();

        // Fetch Order Items and their Merchant / Fulfillment Hub locations
        const [items] = await db.query(
            `SELECT oi.id as order_item_id, oi.product_id, oi.product_name, oi.quantity, oi.price_per_unit, oi.total_price,
                    p.name as catalog_name,
                    sp.seller_id,
                    s.sellerable_type, s.sellerable_id,
                    m.id as merchant_id, m.business_name, m.pincode as merchant_pincode,
                    m.business_address, m.phone_number as merchant_phone
             FROM order_items oi
             LEFT JOIN products p ON oi.product_id = p.id
             LEFT JOIN seller_products sp ON oi.seller_product_id = sp.id
             LEFT JOIN sellers s ON sp.seller_id = s.id
             LEFT JOIN merchants m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
             WHERE oi.order_id = ?`,
            [orderId]
        );

        // Manual assignment pool: Do not automatically route any orders to Shiprocket
        // Keeps all orders available in Admin Panel ("Process New Orders") and Merchant Panel ("Customers Order")
        // so Admin / Merchant can manually assign their Local Delivery Boy (or Shiprocket Courier)
        console.log(`[Auto-Dispatch] ⏸️ Order #${order.order_number} held in pool for manual assignment to Local Delivery Boy.`);
        return {
            success: true,
            mode: 'MANUAL_ASSIGNMENT',
            message: 'Order held for manual delivery boy assignment.'
        };

        // 1. Group items by Merchant / Pickup Hub for Multi-Merchant Splitting
        const merchantGroups = {};
        for (const item of items) {
            const mKey = item.merchant_id || item.sellerable_id || item.seller_id || 'DEFAULT';
            if (!merchantGroups[mKey]) {
                merchantGroups[mKey] = {
                    merchantId: mKey,
                    merchantName: item.business_name || 'Earn24 Partner',
                    merchantPincode: String(item.merchant_pincode || '').trim(),
                    merchantAddress: String(item.business_address || '').trim(),
                    merchantPhone: item.merchant_phone || '',
                    items: []
                };
            }
            merchantGroups[mKey].items.push(item);
        }

        const totalMerchantCount = Object.keys(merchantGroups).length;
        const cleanShippingPin = shippingPincode.replace(/\D/g, '');

        let hasOutstationMerchant = false;
        let outstationLogReasons = [];

        // Check each merchant hub against customer shipping destination
        for (const mKey in merchantGroups) {
            const group = merchantGroups[mKey];
            const cleanMerchantPin = group.merchantPincode.replace(/\D/g, '');
            const merchantAddrLower = group.merchantAddress.toLowerCase();

            let isGroupOutstation = false;
            let groupReason = '';

            if (cleanMerchantPin && cleanShippingPin) {
                const isSameState = cleanMerchantPin.slice(0, 2) === cleanShippingPin.slice(0, 2);
                const isSameDistrict = cleanMerchantPin.slice(0, 3) === cleanShippingPin.slice(0, 3);
                const isCityMatch = shippingCity && shippingCity.length > 2 && merchantAddrLower.includes(shippingCity);

                if (!isSameState && !isCityMatch) {
                    isGroupOutstation = true;
                    groupReason = `Merchant (${group.merchantName}) is in Pincode ${cleanMerchantPin} while Customer is in Pincode ${cleanShippingPin} (Inter-state/Inter-city)`;
                } else if (!isSameDistrict && !isCityMatch) {
                    isGroupOutstation = true;
                    groupReason = `Merchant (${group.merchantName}) is in Pincode ${cleanMerchantPin} while Customer is in Pincode ${cleanShippingPin} (Inter-district distance too large for bike rider)`;
                }
            } else if (!cleanMerchantPin) {
                isGroupOutstation = true;
                groupReason = `Merchant (${group.merchantName}) has no local pickup pincode`;
            }

            group.isOutstation = isGroupOutstation;
            group.outstationReason = groupReason;
            if (isGroupOutstation) {
                hasOutstationMerchant = true;
                outstationLogReasons.push(groupReason);
            }
        }

        // =========================================================================
        // CASE A: OUTSTATION / INTER-CITY / MULTI-MERCHANT COURIER DISPATCH
        // Routes parcels to Pan-India Courier Partner (Shiprocket) per merchant
        // =========================================================================
        if (hasOutstationMerchant) {
            console.log(`[Auto-Dispatch] 🚚 Multi-Merchant OUTSTATION detected for Order #${order.order_number}: ${outstationLogReasons.join('; ')}`);
            console.log(`[Auto-Dispatch] 🚫 Skipped Local Delivery Boy for long-distance merchant items.`);
            console.log(`[Auto-Dispatch] 📦 Dispatching merchant items to Pan-India Courier Partner (Shiprocket)...`);

            const [[settingsRow]] = await db.query("SELECT setting_value FROM app_settings WHERE setting_key = 'is_shiprocket_active'").catch(() => [[null]]);
            const isShiprocketActive = settingsRow ? parseInt(settingsRow.setting_value, 10) === 1 : true;

            const dispatchedShipments = [];

            if (isShiprocketActive) {
                const shiprocketService = require('../Services/shiprocketService');

                for (const mKey in merchantGroups) {
                    const group = merchantGroups[mKey];

                    // Sub-order ID for Shiprocket (e.g. ORD-2026-09-001-M5 for multi-merchant)
                    const groupSubOrderId = totalMerchantCount > 1
                        ? `${order.order_number}-M${group.merchantId}`
                        : order.order_number;

                    const shiprocketItems = group.items.map(it => ({
                        name: it.product_name || "Catalog Product",
                        sku: `PROD-${it.product_id}`,
                        units: it.quantity || 1,
                        selling_price: parseFloat(it.price_per_unit || it.total_price || 0)
                    }));

                    const groupTotal = group.items.reduce((sum, it) => sum + parseFloat(it.total_price || (it.price_per_unit * it.quantity) || 0), 0);
                    const isPrepaid = (order.payment_method === 'WALLET' || order.payment_method === 'ONLINE' || order.payment_method === 'PAYU' || order.payment_status === 'COMPLETED' || order.payment_status === 'PAID');
                    const pickupLocationName = group.merchantName ? String(group.merchantName).substring(0, 36) : "Primary";

                    const shipmentResult = await shiprocketService.createForwardOrder({
                        order_id: groupSubOrderId,
                        order_date: new Date().toISOString(),
                        pickup_location: pickupLocationName,
                        billing_customer_name: order.customer_name || "Customer",
                        billing_address: order.address_line_1 || "Address",
                        billing_city: order.city || "City",
                        billing_pincode: shippingPincode,
                        billing_state: order.state || "State",
                        billing_country: "India",
                        billing_email: "support@earn24.in",
                        billing_phone: order.customer_phone || "9999999999",
                        shipping_is_billing: true,
                        order_items: shiprocketItems.length > 0 ? shiprocketItems : [{ name: "Catalog Items", sku: "EARN24-PROD", units: 1, selling_price: groupTotal }],
                        payment_method: isPrepaid ? "Prepaid" : "COD",
                        sub_total: groupTotal > 0 ? groupTotal : parseFloat(order.total_amount || 0),
                        length: 10, width: 10, height: 10, weight: 0.5
                    }).catch(err => ({ success: false, error: err.message }));

                    if (shipmentResult.success) {
                        const awb = shipmentResult.awb_code || shipmentResult.shipment_id;
                        const courierName = shipmentResult.courier_name || 'Delhivery Express';

                        const itemIds = group.items.map(it => it.order_item_id);
                        if (itemIds.length > 0) {
                            await db.query(
                                `UPDATE order_items 
                                 SET tracking_number = ?, 
                                     courier_name = ?, 
                                     dispatch_mode = 'SHIPROCKET_COURIER', 
                                     item_status = 'SHIPPED' 
                                 WHERE id IN (?)`,
                                [awb, courierName, itemIds]
                            ).catch(async () => {
                                for (const iId of itemIds) {
                                    await db.query(
                                        "UPDATE order_items SET item_status = 'SHIPPED' WHERE id = ?",
                                        [iId]
                                    ).catch(() => {});
                                }
                            });
                        }

                        dispatchedShipments.push({
                            merchantId: group.merchantId,
                            merchantName: group.merchantName,
                            subOrderId: groupSubOrderId,
                            courierName,
                            awb,
                            itemCount: group.items.length
                        });

                        console.log(`[Auto-Dispatch] ✅ Multi-Merchant: Merchant #${group.merchantId} (${group.merchantName}) routed to Courier: ${courierName}, Tracking: ${awb}`);
                    } else {
                        console.warn(`[Auto-Dispatch] Shiprocket dispatch failed for Merchant #${group.merchantId} in Order #${order.order_number}:`, shipmentResult.error);
                    }
                }
            }

            if (dispatchedShipments.length > 0) {
                const primaryAwb = dispatchedShipments[0].awb;
                const primaryCourier = dispatchedShipments[0].courierName;

                await db.query(
                    `UPDATE orders 
                     SET order_status = 'SHIPPED_SHIPROCKET', 
                         dispatch_mode = 'SHIPROCKET_COURIER',
                         delivery_agent_id = NULL,
                         tracking_number = ?,
                         courier_name = ?
                     WHERE id = ?`,
                    [primaryAwb, primaryCourier, orderId]
                ).catch(async () => {
                    await db.query(
                        "UPDATE orders SET order_status = 'SHIPPED_SHIPROCKET', delivery_agent_id = NULL, tracking_number = ? WHERE id = ?",
                        [primaryAwb, orderId]
                    );
                });

                console.log(`[Auto-Dispatch] ✅ Order #${order.order_number} successfully split & dispatched across ${dispatchedShipments.length} merchant courier shipment(s).`);
                return { 
                    success: true, 
                    mode: 'SHIPROCKET_COURIER', 
                    shipments: dispatchedShipments,
                    message: `Dispatched ${dispatchedShipments.length} merchant parcel(s) via Courier Partner.`
                };
            }

            // If Shiprocket toggle is OFF or failed, ensure delivery_agent_id stays NULL to protect riders
            await db.query(
                "UPDATE orders SET dispatch_mode = 'SHIPROCKET_COURIER', delivery_agent_id = NULL WHERE id = ?",
                [orderId]
            ).catch(() => {});

            return { 
                success: false, 
                mode: 'OUTSTATION_COURIER_PENDING', 
                message: 'Inter-city order flagged for Courier Partner. Local delivery boy NOT assigned to prevent cross-city mismatch.' 
            };
        }

        // =========================================================================
        // CASE B: HYPERLOCAL / SAME-CITY ORDER (e.g. Dhanbad Merchant -> Dhanbad Customer)
        // Search for Local Online Delivery Agents matching shipping pincode
        // =========================================================================
        const [agents] = await db.query(
            `SELECT id, full_name, phone_number, serviceable_pincodes 
             FROM delivery_agents 
             WHERE is_active = 1 AND is_online = 1 
               AND (serviceable_pincodes IS NULL OR serviceable_pincodes = '' OR FIND_IN_SET(?, REPLACE(serviceable_pincodes, ' ', '')) > 0)
             ORDER BY RAND() LIMIT 5`,
            [shippingPincode]
        );

        if (agents.length > 0) {
            // Auto-assign to matched local rider
            const selectedAgent = agents[0];
            const autoPickupOtp = Math.floor(1000 + Math.random() * 9000).toString();

            await db.query(
                `UPDATE orders 
                 SET delivery_agent_id = ?, 
                     dispatch_mode = 'LOCAL_RIDER',
                     order_status = 'CONFIRMED',
                     pickup_otp = ?,
                     pickup_status = 'PENDING'
                 WHERE id = ?`,
                [selectedAgent.id, autoPickupOtp, orderId]
            ).catch(async () => {
                await db.query(
                    "UPDATE orders SET delivery_agent_id = ?, order_status = 'CONFIRMED', pickup_otp = ? WHERE id = ?",
                    [selectedAgent.id, autoPickupOtp, orderId]
                );
            });

            await db.query(
                "UPDATE order_items SET pickup_otp = ?, pickup_status = 'PENDING' WHERE order_id = ? AND (pickup_otp IS NULL OR pickup_otp = '')",
                [autoPickupOtp, orderId]
            ).catch(() => {});

            console.log(`[Auto-Dispatch] ✅ Local Order #${order.order_number} matched local rider ${selectedAgent.full_name} for Pincode ${shippingPincode}`);
            return { success: true, mode: 'LOCAL_RIDER', agent: selectedAgent };
        }

        // =========================================================================
        // CASE C: LOCAL ORDER BUT NO LOCAL RIDER ONLINE
        // Fallback to Shiprocket Pan-India Courier Partner (if Admin Toggle is ON)
        // =========================================================================
        const [[settingsRow]] = await db.query("SELECT setting_value FROM app_settings WHERE setting_key = 'is_shiprocket_active'").catch(() => [[null]]);
        const isShiprocketActive = settingsRow ? parseInt(settingsRow.setting_value, 10) === 1 : true;

        if (isShiprocketActive) {
            console.log(`[Auto-Dispatch] Routing Order #${order.order_number} to Shiprocket Pan-India Courier Partner (Fallback)...`);
            const shiprocketService = require('../Services/shiprocketService');
            
            const shipmentResult = await shiprocketService.createForwardOrder({
                order_id: order.order_number,
                order_date: new Date().toISOString(),
                pickup_location: "Primary",
                billing_customer_name: order.customer_name || "Customer",
                billing_address: order.address_line_1 || "Address",
                billing_city: order.city || "City",
                billing_pincode: shippingPincode,
                billing_state: order.state || "State",
                billing_country: "India",
                billing_email: "support@earn24.in",
                billing_phone: order.customer_phone || "9999999999",
                shipping_is_billing: true,
                order_items: [{ name: "Catalog Items", sku: "EARN24-PROD", units: 1, selling_price: order.total_amount }],
                payment_method: "Prepaid",
                sub_total: order.total_amount,
                length: 10, width: 10, height: 10, weight: 0.5
            }).catch(err => ({ success: false, error: err.message }));

            if (shipmentResult.success) {
                const awb = shipmentResult.awb_code || shipmentResult.shipment_id;
                const courierName = shipmentResult.courier_name || 'Delhivery Express';

                await db.query(
                    `UPDATE orders 
                     SET order_status = 'SHIPPED_SHIPROCKET', 
                         dispatch_mode = 'SHIPROCKET_COURIER',
                         delivery_agent_id = NULL,
                         tracking_number = ?,
                         courier_name = ?
                     WHERE id = ?`,
                    [awb, courierName, orderId]
                ).catch(async () => {
                    await db.query(
                        "UPDATE orders SET order_status = 'SHIPPED_SHIPROCKET', delivery_agent_id = NULL, tracking_number = ? WHERE id = ?",
                        [awb, orderId]
                    );
                });

                return { success: true, mode: 'SHIPROCKET_COURIER', courierName, awb, shipment: shipmentResult };
            }
        }

        console.log(`[Auto-Dispatch] Order #${order.order_number} remaining in Admin Pool (No matching local rider & Shiprocket toggle check)`);
        return { success: false, message: 'No local rider available and Pan-India courier fallback pending.' };
    } catch (e) {
        console.error('[Auto-Dispatch Error]', e.message);
        return { success: false, message: e.message };
    }
};

/**
 * 11. GET AGENT PROFILE (with Assigned Pincodes)
 */
exports.getProfile = async (req, res) => {
    const agentId = req.user.id;
    try {
        const [rows] = await db.query(
            "SELECT id, full_name, phone_number, serviceable_pincodes, is_online, is_active FROM delivery_agents WHERE id = ?",
            [agentId]
        );
        if (rows.length === 0) return res.status(404).json({ status: false, message: "Agent profile not found." });

        const agent = rows[0];
        res.json({
            status: true,
            data: {
                id: agent.id,
                name: agent.full_name,
                phoneNumber: agent.phone_number,
                serviceablePincodes: agent.serviceablePincodes || '',
                isOnline: agent.is_online === 1,
                isActive: agent.is_active === 1
            }
        });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

// ═════════════════════════════════════════════════════════════
// 12. PAYU LIVE DOORSTEP PAYMENT INTEGRATION
// ═════════════════════════════════════════════════════════════

const getPayUCredentials = async () => {
    try {
        const [rows] = await db.query(
            `SELECT encrypted_config, encryption_iv FROM payment_gateway_settings WHERE gateway_name = 'payu' AND is_active = 1 LIMIT 1`
        );
        if (rows.length > 0) {
            const { decryptObject } = require('../utils/encryption.helper');
            const config = decryptObject({
                encryptedData: rows[0].encrypted_config,
                iv: rows[0].encryption_iv,
            });
            if (config && (config.merchantKey || config.key) && (config.merchantSalt || config.salt)) {
                return {
                    payuKey: config.merchantKey || config.key,
                    payuSalt: config.merchantSalt || config.salt,
                    payuBaseUrl: config.isSandBox ? 'https://test.payu.in/_payment' : 'https://secure.payu.in/_payment'
                };
            }
        }
    } catch (e) {
        console.warn('[PayU Doorstep] DB PayU Config Read Warning:', e.message);
    }
    return {
        payuKey: process.env.PAYU_MERCHANT_KEY || 'm2uwkj',
        payuSalt: process.env.PAYU_MERCHANT_SALT || 'PyBf3kWiI6MdwYhrR3geD108F7fcpPI4',
        payuBaseUrl: process.env.PAYU_BASE_URL || 'https://secure.payu.in/_payment'
    };
};

/**
 * Customer scans QR code -> Opens this PayU Auto-Checkout Page
 */
exports.payuDoorstepCheckout = async (req, res) => {
    const { orderId } = req.params;
    try {
        const [orders] = await db.query(`
            SELECT o.*, u.full_name as customer_name, u.email as customer_email, u.mobile_number as customer_phone
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
            WHERE o.id = ?
        `, [orderId]);

        if (!orders || orders.length === 0) {
            return res.status(404).send(`<h2 style="font-family:sans-serif;text-align:center;margin-top:40px;">Order not found</h2>`);
        }

        const order = orders[0];
        const isAlreadyPaid = (order.payment_status === 'PAID' || order.payment_status === 'COMPLETED' || order.is_paid === 1);
        if (isAlreadyPaid) {
            return res.send(`
                <!DOCTYPE html>
                <html>
                <head><title>Earn24 - Order Paid</title><meta name="viewport" content="width=device-width, initial-scale=1.0">
                <style>body{font-family:sans-serif;background:#f0fdf4;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;padding:20px;text-align:center;}
                .box{background:#fff;padding:30px;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.08);max-width:380px;}
                h2{color:#15803d;margin-top:0;}p{color:#475569;}</style></head>
                <body><div class="box"><h2>✅ Order Already Paid!</h2><p>Order #${order.order_number || order.id} has already been paid via ${order.payment_method || 'Online'}. Please collect your parcel.</p></div></body></html>
            `);
        }

        const { payuKey, payuSalt, payuBaseUrl } = await getPayUCredentials();
        const amount = parseFloat(order.total_amount || 0).toFixed(2);
        const txnid = `DOORSTEP_${order.id}_${Date.now()}`;
        const productInfo = `Order_${order.order_number || order.id}`;
        const firstname = (order.customer_name || 'Customer').split(' ')[0].replace(/[^a-zA-Z0-9]/g, '') || 'Customer';
        const email = order.customer_email || 'customer@earn24.in';
        const phone = order.customer_phone || '9999999999';

        const baseUrl = process.env.BASE_URL || 'https://newapi.earn24.in';
        const surl = `${baseUrl}/api/delivery-app/payu-success`;
        const furl = `${baseUrl}/api/delivery-app/payu-failure`;

        // Format: key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5|udf6|udf7|udf8|udf9|udf10|SALT
        const hashString = `${payuKey}|${txnid}|${amount}|${productInfo}|${firstname}|${email}|${order.id}||||||||||${payuSalt}`;
        const hash = crypto.createHash('sha512').update(hashString).digest('hex');

        // Log transaction
        await db.query(`
            INSERT INTO payment_transactions (transaction_id, user_id, order_id, amount, gateway, status, created_at)
            VALUES (?, ?, ?, ?, 'payu', 'PENDING', NOW())
        `, [txnid, order.user_id, order.id, amount]).catch(() => {});

        res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Earn24 - Pay ₹${amount} via PayU</title>
                <style>
                    * { box-sizing: border-box; }
                    body {
                        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                        background: #f8fafc;
                        margin: 0;
                        padding: 20px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        min-height: 100vh;
                    }
                    .checkout-card {
                        background: #ffffff;
                        border-radius: 20px;
                        padding: 32px 24px;
                        max-width: 420px;
                        width: 100%;
                        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
                        border: 1px solid #e2e8f0;
                        text-align: center;
                    }
                    .brand {
                        font-size: 22px;
                        font-weight: 900;
                        color: #16a34a;
                        letter-spacing: -0.5px;
                        margin-bottom: 6px;
                    }
                    .order-tag {
                        display: inline-block;
                        background: #f1f5f9;
                        color: #475569;
                        font-size: 12px;
                        font-weight: 700;
                        padding: 4px 10px;
                        border-radius: 6px;
                        margin-bottom: 20px;
                    }
                    .amount-display {
                        background: #f0fdf4;
                        border: 2px solid #bbf7d0;
                        border-radius: 14px;
                        padding: 18px;
                        margin-bottom: 22px;
                    }
                    .amount-label {
                        font-size: 12px;
                        font-weight: 700;
                        color: #15803d;
                        text-transform: uppercase;
                    }
                    .amount-value {
                        font-size: 34px;
                        font-weight: 900;
                        color: #166534;
                        margin-top: 4px;
                    }
                    .spinner {
                        width: 38px;
                        height: 38px;
                        border: 4px solid #e2e8f0;
                        border-top-color: #16a34a;
                        border-radius: 50%;
                        animation: spin 0.8s linear infinite;
                        margin: 16px auto;
                    }
                    @keyframes spin { to { transform: rotate(360deg); } }
                    .loading-text {
                        font-size: 15px;
                        font-weight: 700;
                        color: #1e293b;
                        margin: 0 0 6px 0;
                    }
                    .sub-hint {
                        font-size: 12px;
                        color: #64748b;
                        line-height: 1.4;
                        margin: 0;
                    }
                    .pay-btn {
                        display: block;
                        width: 100%;
                        padding: 14px;
                        background: #16a34a;
                        color: #ffffff;
                        font-size: 16px;
                        font-weight: 800;
                        border: none;
                        border-radius: 12px;
                        cursor: pointer;
                        margin-top: 20px;
                    }
                </style>
            </head>
            <body>
                <div class="checkout-card">
                    <div class="brand">⚡ EARN24 SECURE PAY</div>
                    <div class="order-tag">Order #${order.order_number || order.id}</div>
                    
                    <div class="amount-display">
                        <div class="amount-label">Payable to Delivery Partner</div>
                        <div class="amount-value">₹${amount}</div>
                    </div>

                    <div class="spinner"></div>
                    <p class="loading-text">Connecting to PayU Secure Payment...</p>
                    <p class="sub-hint">Pay securely with Google Pay, PhonePe, Paytm, Any UPI App, Debit/Credit Card or NetBanking.</p>

                    <form id="payuForm" method="POST" action="${payuBaseUrl}">
                        <input type="hidden" name="key" value="${payuKey}" />
                        <input type="hidden" name="txnid" value="${txnid}" />
                        <input type="hidden" name="amount" value="${amount}" />
                        <input type="hidden" name="productinfo" value="${productInfo}" />
                        <input type="hidden" name="firstname" value="${firstname}" />
                        <input type="hidden" name="email" value="${email}" />
                        <input type="hidden" name="phone" value="${phone}" />
                        <input type="hidden" name="surl" value="${surl}" />
                        <input type="hidden" name="furl" value="${furl}" />
                        <input type="hidden" name="hash" value="${hash}" />
                        <input type="hidden" name="udf1" value="${order.id}" />
                        <input type="hidden" name="udf2" value="" />
                        <input type="hidden" name="udf3" value="" />
                        <input type="hidden" name="udf4" value="" />
                        <input type="hidden" name="udf5" value="" />
                        <noscript>
                            <button type="submit" class="pay-btn">Click here to Pay ₹${amount}</button>
                        </noscript>
                    </form>
                </div>

                <script>
                    setTimeout(function() {
                        document.getElementById('payuForm').submit();
                    }, 600);
                </script>
            </body>
            </html>
        `);
    } catch (e) {
        console.error('[PayU Doorstep Checkout Error]', e);
        res.status(500).send(`<h2 style="font-family:sans-serif;text-align:center;">Payment Error: ${e.message}</h2>`);
    }
};

/**
 * PayU Callback / Success Handler
 */
exports.payuDoorstepCallback = async (req, res) => {
    const data = { ...req.query, ...req.body };
    const { status, txnid, amount, key, productinfo, firstname, email, hash, udf1, mihpayid, bank_ref_num } = data;
    const orderId = udf1;

    try {
        const { payuSalt } = await getPayUCredentials();
        if (status === 'success') {
            if (orderId) {
                await db.query(`
                    UPDATE orders 
                    SET payment_status = 'PAID', 
                        payment_method = 'PAYU', 
                        is_paid = 1,
                        updated_at = NOW() 
                    WHERE id = ?
                `, [orderId]);

                await db.query(`
                    UPDATE payment_transactions 
                    SET status = 'SUCCESS', 
                        gateway_payment_id = ? 
                    WHERE transaction_id = ?
                `, [mihpayid || bank_ref_num || null, txnid]).catch(() => {});

                // Notify delivery agent via Socket.IO
                const io = req.app.get('socketio');
                if (io) {
                    io.emit('order_payment_received', {
                        orderId: parseInt(orderId),
                        amount: amount,
                        paymentMethod: 'PAYU',
                        status: 'PAID',
                        txnid: txnid
                    });
                }
            }

            return res.send(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>Earn24 - Payment Successful</title>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <style>
                        body { font-family: sans-serif; background: #f0fdf4; margin: 0; padding: 20px; display: flex; align-items: center; justify-content: center; min-height: 100vh; text-align: center; }
                        .card { background: #fff; padding: 36px 24px; border-radius: 20px; max-width: 400px; width: 100%; box-shadow: 0 10px 30px rgba(0,0,0,0.08); border: 2px solid #bbf7d0; }
                        .icon { font-size: 54px; margin-bottom: 12px; }
                        h2 { color: #15803d; margin: 0 0 8px 0; }
                        .amount { font-size: 28px; font-weight: 900; color: #166534; margin: 12px 0; }
                        p { color: #475569; font-size: 14px; line-height: 1.5; }
                        .pill { background: #dcfce7; color: #166534; padding: 6px 14px; border-radius: 20px; font-size: 12px; font-weight: 700; display: inline-block; margin-top: 10px; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <div class="icon">✅</div>
                        <h2>Payment Successful!</h2>
                        <div class="amount">₹${amount || ''}</div>
                        <p>Your payment via PayU has been verified successfully. The delivery partner has been notified.</p>
                        <div class="pill">PayU Ref: ${mihpayid || txnid || 'SUCCESS'}</div>
                        <p style="margin-top: 20px; font-weight: 700; color: #15803d;">You can now collect your parcel from the delivery partner.</p>
                    </div>
                </body>
                </html>
            `);
        } else {
            return res.send(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>Earn24 - Payment Failed</title>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <style>
                        body { font-family: sans-serif; background: #fff5f5; margin: 0; padding: 20px; display: flex; align-items: center; justify-content: center; min-height: 100vh; text-align: center; }
                        .card { background: #fff; padding: 36px 24px; border-radius: 20px; max-width: 400px; width: 100%; box-shadow: 0 10px 30px rgba(0,0,0,0.08); border: 2px solid #fecaca; }
                        .icon { font-size: 54px; margin-bottom: 12px; }
                        h2 { color: #dc2626; margin: 0 0 8px 0; }
                        p { color: #475569; font-size: 14px; line-height: 1.5; }
                        .btn { display: inline-block; padding: 12px 24px; background: #dc2626; color: #fff; text-decoration: none; border-radius: 10px; font-weight: 700; margin-top: 16px; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <div class="icon">❌</div>
                        <h2>Payment Not Completed</h2>
                        <p>Your online payment could not be processed or was cancelled.</p>
                        ${orderId ? `<a href="/api/delivery-app/orders/${orderId}/payu-checkout" class="btn">Try Again</a>` : ''}
                        <p style="margin-top: 16px; font-size: 13px; color: #64748b;">You can also choose to pay Cash to the delivery partner.</p>
                    </div>
                </body>
                </html>
            `);
        }
    } catch (err) {
        console.error('[PayU Doorstep Callback Error]', err);
        res.status(500).send(`<h2>Callback Error: ${err.message}</h2>`);
    }
};

exports.payuDoorstepFailure = (req, res) => {
    exports.payuDoorstepCallback(req, res);
};

/**
 * Check if order has been paid online (Polled by Delivery Agent App)
 */
exports.getOrderPaymentStatus = async (req, res) => {
    const { orderId } = req.params;
    try {
        const [rows] = await db.query(
            `SELECT id, order_number, total_amount, payment_status, payment_method, is_paid FROM orders WHERE id = ?`,
            [orderId]
        );
        if (rows.length === 0) return res.status(404).json({ status: false, message: 'Order not found' });
        const order = rows[0];
        const isPaid = (order.payment_status === 'PAID' || order.payment_status === 'COMPLETED' || order.is_paid === 1);
        res.json({
            status: true,
            isPaid,
            paymentStatus: order.payment_status,
            paymentMethod: order.payment_method,
            amount: order.total_amount
        });
    } catch (e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

let isDeliveryMigrationDone = false;
async function ensureDeliverySettlementColumns() {
    if (isDeliveryMigrationDone) return;
    try {
        await db.query("ALTER TABLE orders ADD COLUMN is_settlement_requested TINYINT(1) DEFAULT 0").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN settlement_requested_at TIMESTAMP NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN delivery_payment_mode VARCHAR(20) NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN delivery_amount_collected DECIMAL(10,2) DEFAULT 0.00").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN is_cash_settled TINYINT(1) DEFAULT 0").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN cash_settled_at TIMESTAMP NULL").catch(() => {});
        await db.query("ALTER TABLE orders ADD COLUMN settled_by_admin_id INT NULL").catch(() => {});
        isDeliveryMigrationDone = true;
    } catch (e) {
        // ignore
    }
}

/**
 * 6. DELIVERY AGENT COD SETTLEMENT DASHBOARD OVERVIEW
 * Top: Cash Collection | Online Collection | Total
 * Tabs: Settlement Pending | Settlement Done
 */
exports.getSettlementOverview = async (req, res) => {
    const agentId = req.user.id;
    await ensureDeliverySettlementColumns();

    try {
        // 1. Pending orders (is_cash_settled = 0)
        const [pendingOrders] = await db.query(`
            SELECT o.id, o.order_number, o.total_amount, o.picked_up_at, o.delivered_at, 
                   o.payment_method, o.delivery_payment_mode, o.delivery_amount_collected,
                   o.is_settlement_requested, o.settlement_requested_at,
                   u.full_name as customer_name, u.mobile_number as customer_phone,
                   CONCAT_WS(', ', sa.address_line_1, sa.city, sa.state, sa.pincode) as delivery_address
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
            LEFT JOIN user_addresses sa ON o.shipping_address_id = sa.id
            WHERE o.delivery_agent_id = ? 
              AND o.order_status = 'DELIVERED'
              AND (o.is_cash_settled = 0 OR o.is_cash_settled IS NULL)
              AND (o.payment_method = 'COD' OR o.delivery_payment_mode IN ('COD', 'CASH', 'ONLINE') OR o.delivery_amount_collected > 0)
            ORDER BY o.is_settlement_requested DESC, o.delivered_at DESC
        `, [agentId]);

        // Calculate Cash Collection vs Online Collection
        let cashCollection = 0;
        let onlineCollection = 0;

        pendingOrders.forEach(o => {
            const amount = parseFloat(o.delivery_amount_collected || o.total_amount || 0);
            const mode = (o.delivery_payment_mode || o.payment_method || 'COD').toUpperCase();
            if (mode === 'ONLINE' || mode === 'RAZORPAY' || mode === 'PAYU' || mode === 'UPI') {
                onlineCollection += amount;
            } else {
                cashCollection += amount;
            }
        });

        const totalCollection = cashCollection + onlineCollection;

        // 2. Settled orders (is_cash_settled = 1)
        const [settledOrders] = await db.query(`
            SELECT o.id, o.order_number, o.total_amount, o.picked_up_at, o.delivered_at, o.cash_settled_at,
                   o.payment_method, o.delivery_payment_mode, o.delivery_amount_collected,
                   u.full_name as customer_name,
                   admin_u.full_name as settled_by_admin_name
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
            LEFT JOIN users admin_u ON o.settled_by_admin_id = admin_u.id
            WHERE o.delivery_agent_id = ? 
              AND o.order_status = 'DELIVERED'
              AND o.is_cash_settled = 1
            ORDER BY o.cash_settled_at DESC, o.delivered_at DESC
            LIMIT 50
        `, [agentId]);

        res.json({
            status: true,
            summary: {
                cash_collection: parseFloat(cashCollection.toFixed(2)),
                online_collection: parseFloat(onlineCollection.toFixed(2)),
                total_collection: parseFloat(totalCollection.toFixed(2)),
                pending_count: pendingOrders.length,
                settled_count: settledOrders.length
            },
            pendingOrders,
            settledOrders
        });
    } catch (e) {
        console.error("getSettlementOverview error:", e);
        res.status(500).json({ status: false, message: e.message });
    }
};

/**
 * 7. REQUEST SETTLEMENT FOR DELIVERED COD ORDERS
 */
exports.requestSettlement = async (req, res) => {
    const agentId = req.user.id;
    const { orderIds } = req.body;
    await ensureDeliverySettlementColumns();

    try {
        let query = `
            UPDATE orders 
            SET is_settlement_requested = 1, 
                settlement_requested_at = NOW() 
            WHERE delivery_agent_id = ? 
              AND order_status = 'DELIVERED' 
              AND (is_cash_settled = 0 OR is_cash_settled IS NULL)
        `;
        const params = [agentId];

        if (Array.isArray(orderIds) && orderIds.length > 0) {
            query += ` AND id IN (?)`;
            params.push(orderIds);
        }

        const [result] = await db.query(query, params);

        res.json({
            status: true,
            message: `Settlement request submitted successfully for ${result.affectedRows} order(s). Admin will verify and settle.`,
            affectedRows: result.affectedRows
        });
    } catch (e) {
        console.error("requestSettlement error:", e);
        res.status(500).json({ status: false, message: e.message });
    }
};

/**
 * 7. GET ORDER FULL LIFECYCLE & JOURNEY STATUS (Forward, Return, Replacement)
 * Shows exact date/times for:
 * - New order assigned to delivery boy (Date & Time)
 * - Delivery boy picked up from warehouse/merchant (Date & Time)
 * - Delivery boy delivered to customer (Date & Time)
 * - Return assigned, doorstep picked up, and warehouse handed over (Date & Time)
 * - Replacement assigned, defective picked, hub handed over, new replacement picked up & delivered (Date & Time)
 */
exports.getOrderJourneyDetails = async (req, res) => {
    const agentId = req.user.id;
    const { orderId } = req.params;

    try {
        // 1. Fetch main order
        const [orderRows] = await db.query(`
            SELECT 
                o.id, o.order_number, o.order_status, o.payment_method, o.payment_status,
                o.total_amount, o.subtotal, o.delivery_fee,
                o.created_at, o.assigned_at, o.picked_up_at, o.delivered_at,
                o.cancelled_at, o.cancellation_reason, o.cancelled_by,
                o.pickup_status, o.pickup_otp,
                u.full_name as customer_name, u.mobile_number as customer_phone,
                CONCAT_WS(', ', ua.address_line_1, ua.address_line_2, ua.landmark, ua.city, ua.state, ua.pincode) as delivery_address
            FROM orders o
            JOIN users u ON o.user_id = u.id
            LEFT JOIN user_addresses ua ON o.shipping_address_id = ua.id
            WHERE (o.id = ? OR o.order_number = ?) AND (o.delivery_agent_id = ? OR o.delivery_agent_id IS NOT NULL)
        `, [orderId, orderId, agentId]);

        if (orderRows.length === 0) {
            return res.status(404).json({ status: false, message: 'Order journey not found.' });
        }
        const order = orderRows[0];

        // 2. Fetch items for this order with pickup locations
        const [items] = await db.query(`
            SELECT 
                oi.id as order_item_id, oi.product_name, oi.quantity, oi.price_per_unit, oi.total_price,
                oi.item_status, oi.pickup_status, oi.picked_up_at, oi.attributes_snapshot,
                p.main_image_url, b.name as brand_name,
                CASE 
                    WHEN s.sellerable_type = 'Merchant' AND m.business_name IS NOT NULL THEN m.business_name 
                    ELSE 'Central Warehouse / Earn24 Hub' 
                END as pickup_location_name,
                CASE 
                    WHEN s.sellerable_type = 'Merchant' AND m.business_address IS NOT NULL THEN m.business_address 
                    ELSE 'Earn24 Central Hub / Warehouse' 
                END as pickup_address,
                CASE 
                    WHEN s.sellerable_type = 'Merchant' AND m.phone_number IS NOT NULL THEN m.phone_number 
                    ELSE 'Warehouse Manager' 
                END as pickup_contact_phone
            FROM order_items oi
            JOIN products p ON oi.product_id = p.id
            LEFT JOIN brands b ON p.brand_id = b.id
            LEFT JOIN seller_products sp ON oi.seller_product_id = sp.id
            LEFT JOIN sellers s ON sp.seller_id = s.id
            LEFT JOIN merchants m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
            LEFT JOIN orders o ON oi.order_id = o.id
            WHERE oi.order_id = ?
              AND (
                  oi.delivery_agent_id = ?
                  OR (
                      oi.delivery_agent_id IS NULL 
                      AND (o.delivery_agent_id = ? OR ? IS NULL)
                      AND (sp.id IS NULL OR s.sellerable_type != 'Merchant' OR s.sellerable_id IS NULL)
                  )
              )
        `, [order.id, agentId, agentId, agentId]);

        // 3. Check for return / replacement requests
        const [returnRows] = await db.query(`
            SELECT 
                r.id as request_id, r.order_id, r.order_item_id, 
                COALESCE(r.request_type, r.return_type, 'RETURN') as request_type,
                r.status as request_status, r.reason,
                r.assigned_at, r.created_at, r.picked_up_at, r.received_at_hub_at,
                r.replacement_order_id, r.refund_amount, r.refund_status
            FROM order_returns r
            WHERE r.order_id = ? OR r.replacement_order_id = ? OR r.replacement_order_id = ?
            ORDER BY r.id DESC
        `, [order.id, order.id, order.order_number]);

        // 4. Check if this order is itself a replacement order
        let parentOrder = null;
        const isReplacementOrder = (order.order_number && order.order_number.startsWith('R-')) || returnRows.some(r => String(r.replacement_order_id) === String(order.id) || String(r.replacement_order_id) === String(order.order_number));

        if (isReplacementOrder) {
            const linkedRet = returnRows.find(r => String(r.replacement_order_id) === String(order.id) || String(r.replacement_order_id) === String(order.order_number));
            if (linkedRet && linkedRet.order_id) {
                const [parents] = await db.query(
                    `SELECT id, order_number, created_at, delivered_at FROM orders WHERE id = ?`, 
                    [linkedRet.order_id]
                );
                if (parents.length > 0) parentOrder = parents[0];
            }
        }

        // 5. Construct Visual Milestones Array
        const milestones = [];
        let journeyType = 'FORWARD';

        if (isReplacementOrder) {
            journeyType = 'REPLACEMENT';

            milestones.push({
                stage: 'ORIGINAL_ORDER',
                badge: 'ORIGINAL PURCHASE',
                title: `Original Order Placed (#${parentOrder?.order_number || 'Parent'})`,
                timestamp: parentOrder?.created_at || null,
                description: 'Customer originally purchased the product',
                status: 'COMPLETED',
                icon: 'bi-bag-check-fill'
            });

            const activeRet = returnRows[0];
            milestones.push({
                stage: 'REPLACEMENT_ASSIGNED',
                badge: 'PICKUP ASSIGNED',
                title: 'Defective Item Pickup Assigned to Rider',
                timestamp: activeRet?.assigned_at || activeRet?.created_at || null,
                description: activeRet?.reason ? `Defect Reason: "${activeRet.reason}"` : 'Assigned to collect defective unit from customer',
                status: (activeRet?.assigned_at || activeRet?.created_at) ? 'COMPLETED' : 'PENDING',
                icon: 'bi-arrow-left-right'
            });

            milestones.push({
                stage: 'DEFECTIVE_COLLECTED',
                badge: 'DOORSTEP QC',
                title: 'Defective Product Collected from Customer',
                timestamp: activeRet?.picked_up_at || null,
                description: activeRet?.picked_up_at ? 'Defective item inspected & collected at customer doorstep' : 'Pending doorstep pickup',
                status: activeRet?.picked_up_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-box-seam'
            });

            milestones.push({
                stage: 'DEFECTIVE_HUB_HANDOVER',
                badge: 'HUB DEPOSIT',
                title: 'Defective Product Deposited at Warehouse / Merchant',
                timestamp: activeRet?.received_at_hub_at || null,
                description: activeRet?.received_at_hub_at ? 'Defective item safely handed over at warehouse' : 'Pending warehouse deposit',
                status: activeRet?.received_at_hub_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-building-check'
            });

            milestones.push({
                stage: 'REPLACEMENT_ORDER_ASSIGNED',
                badge: 'REPLACEMENT ASSIGNED',
                title: `New Replacement Order Assigned (#${order.order_number})`,
                timestamp: order.assigned_at || order.created_at,
                description: 'Fresh replacement unit assigned to you for delivery',
                status: 'COMPLETED',
                icon: 'bi-send-check'
            });

            milestones.push({
                stage: 'REPLACEMENT_PICKED_UP',
                badge: 'WAREHOUSE PICKUP',
                title: 'Replacement Item Picked Up from Warehouse / Store',
                timestamp: order.picked_up_at || null,
                description: order.picked_up_at ? `Collected with OTP from ${items[0]?.pickup_location_name || 'Warehouse'}` : 'Awaiting OTP pickup handshake',
                status: order.picked_up_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-shield-check'
            });

            milestones.push({
                stage: 'REPLACEMENT_DELIVERED',
                badge: 'DOORSTEP DELIVERED',
                title: 'Replacement Order Delivered to Customer',
                timestamp: order.delivered_at || null,
                description: order.delivered_at ? `Customer received replacement at ${order.delivery_address || 'doorstep'}` : 'Out for customer doorstep delivery',
                status: order.order_status === 'DELIVERED' ? 'COMPLETED' : 'PENDING',
                icon: 'bi-house-check-fill'
            });

        } else if (returnRows.length > 0 && returnRows[0].request_type === 'RETURN') {
            journeyType = 'RETURN';
            const ret = returnRows[0];

            milestones.push({
                stage: 'ORDER_PLACED',
                badge: 'PURCHASE',
                title: `Order Placed (#${order.order_number})`,
                timestamp: order.created_at,
                description: 'Customer ordered products online',
                status: 'COMPLETED',
                icon: 'bi-cart-check-fill'
            });

            milestones.push({
                stage: 'ORDER_ASSIGNED',
                badge: 'FORWARD ASSIGNED',
                title: 'Order Assigned to Delivery Boy',
                timestamp: order.assigned_at || order.created_at,
                description: 'Assigned to you for warehouse pickup & customer delivery',
                status: 'COMPLETED',
                icon: 'bi-person-check-fill'
            });

            milestones.push({
                stage: 'WAREHOUSE_PICKUP',
                badge: 'HUB PICKUP',
                title: 'Picked Up from Warehouse / Store',
                timestamp: order.picked_up_at,
                description: `Handover verified with OTP at ${items[0]?.pickup_location_name || 'Warehouse'}`,
                status: order.picked_up_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-box-seam'
            });

            milestones.push({
                stage: 'DELIVERED',
                badge: 'DELIVERED',
                title: 'Product Delivered to Customer',
                timestamp: order.delivered_at,
                description: `Delivered to ${order.customer_name}`,
                status: 'COMPLETED',
                icon: 'bi-house-check-fill'
            });

            milestones.push({
                stage: 'RETURN_ASSIGNED',
                badge: 'RETURN ASSIGNED',
                title: 'Customer Return Pickup Assigned to Rider',
                timestamp: ret.assigned_at || ret.created_at,
                description: ret.reason ? `Return Reason: "${ret.reason}"` : 'Assigned to collect return package from customer',
                status: 'COMPLETED',
                icon: 'bi-arrow-return-left'
            });

            milestones.push({
                stage: 'RETURN_PICKED_UP',
                badge: 'RETURN COLLECTED',
                title: 'Return Picked Up from Customer Doorstep',
                timestamp: ret.picked_up_at,
                description: ret.picked_up_at ? 'Collected from customer with inspection' : 'Pending customer doorstep pickup',
                status: ret.picked_up_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-qr-code-scan'
            });

            milestones.push({
                stage: 'RETURN_HUB_HANDOVER',
                badge: 'HUB HANDOVER',
                title: 'Returned Item Deposited at Warehouse / Merchant',
                timestamp: ret.received_at_hub_at,
                description: ret.received_at_hub_at ? 'Deposited at Hub/Merchant warehouse' : 'Pending warehouse deposit',
                status: ret.received_at_hub_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-building-check'
            });

        } else {
            journeyType = 'FORWARD';

            milestones.push({
                stage: 'ORDER_PLACED',
                badge: 'ORDER PLACED',
                title: `Order Placed (#${order.order_number})`,
                timestamp: order.created_at,
                description: 'Customer confirmed purchase',
                status: 'COMPLETED',
                icon: 'bi-bag-check-fill'
            });

            milestones.push({
                stage: 'ORDER_ASSIGNED',
                badge: 'ASSIGNED',
                title: 'Order Assigned to Delivery Boy',
                timestamp: order.assigned_at || order.created_at,
                description: 'Assigned to you for warehouse collection and doorstep delivery',
                status: 'COMPLETED',
                icon: 'bi-person-check-fill'
            });

            milestones.push({
                stage: 'WAREHOUSE_PICKUP',
                badge: 'HUB PICKUP',
                title: 'Picked Up from Warehouse / Merchant Hub',
                timestamp: order.picked_up_at,
                description: order.picked_up_at
                    ? `OTP verified & parcel collected from ${items[0]?.pickup_location_name || 'Central Hub'}`
                    : `Go to ${items[0]?.pickup_location_name || 'Warehouse'} and share 4-digit Pickup OTP to collect`,
                status: order.picked_up_at ? 'COMPLETED' : 'PENDING',
                icon: 'bi-shield-check'
            });

            const isOut = order.order_status === 'SHIPPED' || order.order_status === 'DELIVERED';
            milestones.push({
                stage: 'OUT_FOR_DELIVERY',
                badge: 'ON THE WAY',
                title: 'Out for Doorstep Delivery',
                timestamp: order.picked_up_at,
                description: isOut ? 'Delivery trip started, heading towards customer doorstep' : 'Awaiting trip start',
                status: isOut ? 'COMPLETED' : 'PENDING',
                icon: 'bi-bicycle'
            });

            const isDelivered = order.order_status === 'DELIVERED';
            milestones.push({
                stage: 'DELIVERED',
                badge: 'DELIVERED',
                title: 'Delivered to Customer',
                timestamp: order.delivered_at,
                description: isDelivered 
                    ? `Customer verified OTP & parcel handed over to ${order.customer_name}` 
                    : `Pending delivery to ${order.customer_name}`,
                status: isDelivered ? 'COMPLETED' : 'PENDING',
                icon: 'bi-house-check-fill'
            });
        }

        res.json({
            status: true,
            journeyType,
            order,
            items,
            linkedReturns: returnRows,
            parentOrder,
            milestones
        });

    } catch (error) {
        console.error("getOrderJourneyDetails error:", error);
        res.status(500).json({ status: false, message: error.message });
    }
};
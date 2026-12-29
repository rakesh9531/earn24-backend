const express = require('express');
const router = express.Router();
const deliveryAppController = require('../Controllers/deliveryAppController');
const { auth } = require('../Middleware/auth'); // Your existing JWT auth middleware

// 1. Authentication & Password Reset for Agent
router.post('/login', deliveryAppController.login);
router.post('/forgot-password/request-link', deliveryAppController.requestResetLink);
router.post('/forgot-password/reset', deliveryAppController.resetPasswordWithLink);

// 2. Fetch Assigned Orders
router.get('/my-orders', auth, deliveryAppController.getMyOrders);
router.post('/send-otp', auth, deliveryAppController.sendDeliveryOTP);
router.post('/verify-otp', auth, deliveryAppController.verifyOTP);
// 3. Start Delivery (Generates OTP)
router.post('/start-delivery', auth, deliveryAppController.startDelivery);

// 4. Verify OTP & Complete (Handles Cash/Online Payment)
router.post('/complete-delivery', auth, deliveryAppController.completeDelivery);


router.get('/stats', auth, deliveryAppController.getAgentStats);
router.post('/accept-assignment', auth, deliveryAppController.acceptAssignment);
router.post('/reject-assignment', auth, deliveryAppController.rejectAssignment);
router.post('/cancel-assignment', auth, deliveryAppController.cancelAssignment);

router.get('/history', auth, deliveryAppController.getHistory);
router.get('/orders/:orderId/journey', auth, deliveryAppController.getOrderJourneyDetails);
router.get('/earnings-summary', auth, deliveryAppController.getEarningsSummary);

// Settlement Routes for Delivery Agent
router.get('/settlements/overview', auth, deliveryAppController.getSettlementOverview);
router.post('/settlements/request', auth, deliveryAppController.requestSettlement);

// Reverse Pickup & Replacement Delivery Task Routes for Delivery Agent
router.get('/pickup-tasks', auth, deliveryAppController.getPickupTasks);
router.post('/complete-pickup', auth, deliveryAppController.completeReversePickup);
router.post('/complete-replacement-delivery', auth, deliveryAppController.completeReplacementDelivery);

// 5. PayU Doorstep Payment Integration (Public for Customer Scanner & PayU Webhooks)
router.get('/orders/:orderId/payu-checkout', deliveryAppController.payuDoorstepCheckout);
router.post('/payu-callback', deliveryAppController.payuDoorstepCallback);
router.all('/payu-success', deliveryAppController.payuDoorstepCallback);
router.all('/payu-failure', deliveryAppController.payuDoorstepFailure);
router.get('/orders/:orderId/payment-status', deliveryAppController.getOrderPaymentStatus);

module.exports = router;
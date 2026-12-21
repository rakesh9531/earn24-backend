// const express = require('express');
// const router = express.Router();
// const userController = require('../Controllers/userController');
// const authentication = require('../Middleware/auth');


// router.post('/userLogin', userController.userLogin)

// router.get('/profile', userController.getUserProfile);


// // GET /api/me/summary
// // Fetches the user's wallet balance, total BV, and downline count
// router.get('/summary', userController.getDashboardSummary);

// // GET /api/me/profit-history
// // Fetches the user's personal profit ledger (cash transactions)
// router.get('/profit-history', userController.getProfitHistory);

// // GET /api/me/bv-history
// // Fetches the user's personal BV ledger (points transactions)
// router.get('/bv-history', userController.getBvHistory);

// // GET /api/me/downline
// // Fetches the user's direct referrals (Level 1)
// router.get('/downline', userController.getDownline);

// module.exports = router;







const express = require('express');
const router = express.Router();
const userController = require('../Controllers/userController');
const favoriteController = require('../Controllers/favoriteController');
const suggestionController = require('../Controllers/suggestionController');
const { auth } = require('../Middleware/auth'); // Only `auth` is needed here

// Public routes for registration and login are moved to authRoutes.js
const createUploader = require('../Middleware/uploaderFactory'); // Your existing uploader factory
// All routes below require the user to be logged in.
// router.use(auth);

const uploadProfile = createUploader('profiles');



// --- New REGISTRATION FLOW ---
// 1. User fills form -> Validates -> Saves to Temp DB -> Sends OTP
router.post('/register/initiate', userController.registerInitiate);

// 2. User enters OTP -> Moves data from Temp to Users Table -> Auto Logs in
router.post('/register/verify', userController.verifyRegistrationOtp);

// Email OTP Verification
router.post('/send-email-otp', userController.sendEmailOtp);
router.post('/verify-email-otp', userController.verifyEmailOtp);

// --- LOGIN FLOW (Standard) ---
router.post('/loginUser', userController.loginUser);

// --- FORGOT PASSWORD FLOW ---
router.post('/forgot-password/initiate', userController.forgotPasswordInitiate);
router.post('/forgot-password/verify', userController.resetPasswordVerify); // Resets password immediately

// --- SHARED ---
router.post('/resend-otp', userController.resendOtp);






// OLD REGISTARTION
// router.post('/registerUser', userController.registerUser)


router.get('/profile', auth, userController.getUserProfile);
router.put('/profile/update', auth, uploadProfile.single('profileImage'), userController.updateUserProfile);
router.post('/profile/send-mobile-otp', auth, userController.sendProfileMobileOtp);
router.post('/profile/verify-mobile-otp', auth, userController.verifyProfileMobileOtp);
router.post('/profile/send-email-otp', auth, userController.sendProfileEmailOtp);
router.post('/profile/verify-email-otp', auth, userController.verifyProfileEmailOtp);
router.get('/summary', auth, userController.getDashboardSummary);
router.get('/profit-history', auth, userController.getProfitHistory);
router.get('/bv-history', auth, userController.getBvHistory);
router.get('/downline', auth, userController.getDownline);

router.get('/mlm/my-network-tree', auth, userController.getMyInitialNetworkTree);
router.get('/mlm/tree-node/:userId', auth, userController.getMlmTreeNode);

// --- WALLET ROUTES ---
router.get('/wallet/balance', auth, userController.getWalletBalance);
router.get('/wallet/history', auth, userController.getWalletHistory);

// --- FAVORITES ROUTES ---
router.post('/favorites/toggle', auth, favoriteController.toggleFavorite);
router.get('/favorites', auth, favoriteController.getFavorites);

// --- USER SUGGESTIONS BOX ROUTES ---
router.post('/suggestions', auth, suggestionController.createSuggestion);
router.get('/suggestions', auth, suggestionController.getMySuggestions);

// --- ACCOUNT DELETION ---
router.post('/delete-account', auth, userController.deleteUserAccount);

module.exports = router;
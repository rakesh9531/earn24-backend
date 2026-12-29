// const express = require('express');
// const router = express.Router();
// const adminController = require('../Controllers/adminController')
// const authentication = require('../Middleware/auth');
// const upload = require('../Middleware/upload');
// // Example routes

// router.post('/createAdmin', adminController.createAdmin)

// // admin Login api
// router.post('/adminLogin', adminController.adminLogin)


// // Client management apis for admin panel 
// router.post("/getAllUserList", adminController.getAllUserList)


// // Category apis for admin panel
// router.post('/addCategory', upload.single('image'), adminController.addCategory);
// router.get('/getAllCategories', adminController.getAllCategories);
// router.get('/getCategory/:id', adminController.getCategoryById);
// router.patch('/updateCategory/:id', upload.single('image'), adminController.updateCategory);
// router.delete('/deleteCategory/:id', adminController.deleteCategory); // soft delete


// // SubCategory routes
// router.post('/addSubCategory', upload.single('image'), adminController.addSubCategory);
// router.get('/getAllSubCategories', adminController.getAllSubCategories);
// router.get('/getSubCategory/:id', adminController.getSubCategoryById);
// router.patch('/updateSubCategory/:id', upload.single('image'), adminController.updateSubCategory);
// router.delete('/deleteSubCategory/:id', adminController.deleteSubCategory); // soft delete


// module.exports = router;














const express = require('express');
const router = express.Router();
const adminController = require('../Controllers/adminController');
const { auth, can } = require('../Middleware/auth');
const upload = require('../Middleware/upload');
const pageController = require('../Controllers/pageController');
const webPageController = require('../Controllers/webPageController');
const suggestionController = require('../Controllers/suggestionController');
const createUploader = require('../Middleware/uploaderFactory');

// 2. CALL IT DIRECTLY
const uploadLandingImages = createUploader('landing-images');

const landingUploadMiddleware = uploadLandingImages.fields([
    { name: 'main_image', maxCount: 1 },      // The Big Hero Banner/App Icon
    { name: 'gallery_images', maxCount: 8 }   // Multiple App Screenshots
]);

// Public route for login is moved to authRoutes.js
// Unprotected route to create the very first admin
router.post('/createAdmin', adminController.createAdmin);

// Protected routes below
router.post('/change-password', auth, adminController.changeAdminPassword);
router.post("/getAllUserList", auth, can('users:read'), adminController.getAllUserList);
router.get("/users/:userId/details", auth, can('users:read'), adminController.getUserDetailsForAdmin);

// Category routes
router.post('/addCategory', auth, can('categories:create'), upload.single('image'), adminController.addCategory);
router.get('/getAllCategories', auth, can('categories:read'), adminController.getAllCategories);
router.get('/getCategory/:id', auth, can('categories:read'), adminController.getCategoryById);
router.patch('/updateCategory/:id', auth, can('categories:update'), upload.single('image'), adminController.updateCategory);
router.delete('/deleteCategory/:id', auth, can('categories:delete'), adminController.deleteCategory);

// SubCategory routes
router.post('/addSubCategory', auth, can('subcategories:create'), upload.single('image'), adminController.addSubCategory);
router.get('/getAllSubCategories', auth, can('subcategories:read'), adminController.getAllSubCategories);
router.get('/getSubCategory/:id', auth, can('subcategories:read'), adminController.getSubCategoryById);
router.patch('/updateSubCategory/:id', auth, can('subcategories:update'), upload.single('image'), adminController.updateSubCategory);
router.delete('/deleteSubCategory/:id', auth, can('subcategories:delete'), adminController.deleteSubCategory);


const merchantDocUpload = upload.fields([
    { name: 'pan_card_doc', maxCount: 1 },
    { name: 'aadhaar_card_doc', maxCount: 1 },
    { name: 'gst_cert_doc', maxCount: 1 },
    { name: 'bank_passbook_doc', maxCount: 1 }
]);


router.get("/merchants/all", auth, can('users:read'), adminController.getAllMerchants);
router.post("/merchants/send-otp", auth, can('merchants:create'), adminController.sendMerchantOnboardingOtp);
router.post("/merchants/verify-otp", auth, can('merchants:create'), adminController.verifyMerchantOnboardingOtp);
router.post("/merchants/create", auth, can('merchants:create'), merchantDocUpload, adminController.createMerchantByAdmin);
router.put("/merchants/:merchantId", auth, merchantDocUpload, adminController.updateMerchantByAdmin);
router.post("/merchants/action/:merchantId", auth, adminController.approveOrRejectMerchant);
router.patch("/merchants/:merchantId/toggle-status", auth, adminController.toggleMerchantStatus);
router.delete("/merchants/:merchantId", auth, adminController.deleteMerchantByAdmin);
router.get("/merchants/:merchantId/details", auth, adminController.getMerchantDetailsForAdmin);








router.get('/mlm/list-users', auth, adminController.getPaginatedUsers);
router.get('/mlm/search-users', auth, adminController.searchUsersForTree);
router.get('/mlm/tree-node/:userId', auth, adminController.getDownlineForTreeNode);



// --- App Pages Management (Admin Only) ---
router.get('/pages/all', auth, can('settings:read'), pageController.getAllPages);
router.post('/pages/update', auth, can('settings:manage'), pageController.updatePageContent);

// --- User Suggestions Box Management (Admin Only) ---
router.get('/suggestions', auth, can('settings:read'), suggestionController.getAllSuggestionsAdmin);
router.patch('/suggestions/:id', auth, can('settings:manage'), suggestionController.updateSuggestionStatusAdmin);
router.delete('/suggestions/:id', auth, can('settings:manage'), suggestionController.deleteSuggestionAdmin);

// --- Public Access (No Auth needed for Mobile App to read Privacy Policy) ---
// Note: Register this in your top-level route.js if you want it strictly public
router.get('/public/page', pageController.getPageContent);

// Dashboard Statistics (Admin Only)
router.get('/dashboard/stats', adminController.getAdminDashboardStats);
router.get('/public/landing-content', webPageController.getLandingPage);

// --- ADMIN ROUTE (For your admin panel) ---
router.post('/update-landing',auth,can('settings:manage'),landingUploadMiddleware,webPageController.updateLandingPage);
router.post('/run-binary-matching', auth, can('settings:manage'), adminController.runBinaryMatchingManual);
router.post('/run-fund-distribution', auth, can('settings:manage'), adminController.runFundDistributionManual);

// Reports routes
router.get('/reports/finance', auth, can('settings:read'), adminController.getFinanceReport);
router.get('/reports/fund-distributions', auth, can('settings:read'), adminController.getFundDistributionReport);

// ── Merchant Settlements (Admin) ──
const walletCtrl = require('../Controllers/merchantWalletController');
router.get('/settlements/pending',       auth, walletCtrl.adminGetAllSettlements);
router.patch('/settlements/:id/pay',     auth, walletCtrl.adminMarkSettlementPaid);

// ── Return & Replacement Management (Admin) ──
const returnCtrl = require('../Controllers/returnController');
router.get('/returns/all',                     auth, returnCtrl.adminGetAllReturnRequests);
router.patch('/returns/:id/resolve',           auth, returnCtrl.adminResolveReturn);
router.patch('/returns/:id/assign-agent',      auth, returnCtrl.adminAssignPickup);
router.patch('/returns/:id/process-upi-refund', auth, returnCtrl.adminProcessUpiRefund);

module.exports = router;
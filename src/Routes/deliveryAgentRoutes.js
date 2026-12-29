// const express = require('express');
// const router = express.Router();
// const deliveryAgentController = require('../Controllers/deliveryAgentController');
// // const { authMiddleware, isAdmin } = require('../middleware/authMiddleware');

// // For a real app, all these routes should be protected and only accessible by an Admin.
// // router.use(authMiddleware, isAdmin);

// // GET /api/admin/delivery-agents/ - Get all delivery agents (for management page)
// router.get('/', deliveryAgentController.getAllAgents);

// // POST /api/admin/delivery-agents/create - Create a new delivery agent
// router.post('/create', deliveryAgentController.createAgent);

// // PUT /api/admin/delivery-agents/update/:agentId - Update an agent's details
// router.put('/update/:agentId', deliveryAgentController.updateAgent);

// // PATCH /api/admin/delivery-agents/toggle-status/:agentId - Quickly activate/deactivate an agent
// router.patch('/toggle-status/:agentId', deliveryAgentController.toggleAgentStatus);

// // DELETE /api/admin/delivery-agents/delete/:agentId - Delete an agent
// router.delete('/delete/:agentId', deliveryAgentController.deleteAgent);

// module.exports = router;







const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const deliveryAgentController = require('../Controllers/deliveryAgentController');
const { auth, can } = require('../Middleware/auth');

const agentUploadDir = path.join(__dirname, '../uploads/delivery-agents');
if (!fs.existsSync(agentUploadDir)) {
    fs.mkdirSync(agentUploadDir, { recursive: true });
}

const agentDocStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, agentUploadDir),
    filename: (req, file, cb) => {
        const suffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
        cb(null, `${file.fieldname}-${suffix}${path.extname(file.originalname)}`);
    }
});

const agentDocUpload = multer({
    storage: agentDocStorage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const mime = String(file.mimetype || '').toLowerCase();
        const isStrictImage = ['image/jpeg', 'image/jpg', 'image/png'].includes(mime);
        const isDocOrImage = isStrictImage || mime === 'application/pdf';

        if (file.fieldname === 'personal_photo' || file.fieldname === 'aadhaar_doc') {
            return isStrictImage
                ? cb(null, true)
                : cb(new Error('Personal Photo and Aadhaar must be JPEG or PNG images.'), false);
        }
        return isDocOrImage
            ? cb(null, true)
            : cb(new Error('Unsupported file format. Upload JPEG, PNG, or PDF.'), false);
    }
}).fields([
    { name: 'personal_photo', maxCount: 1 },
    { name: 'aadhaar_doc', maxCount: 1 },
    { name: 'vehicle_front_image', maxCount: 1 },
    { name: 'vehicle_back_image', maxCount: 1 },
    { name: 'rc_doc', maxCount: 1 },
    { name: 'dl_doc', maxCount: 1 }
]);

// ==========================================================
// === THE FIX IS HERE ===
// ==========================================================
// REMOVED the blanket router.use() middleware.
// Instead, we will apply `auth` to each route individually.
// ==========================================================

// A manager or admin can READ the list of agents.
router.get('/', auth, can('deliveryAgent:read'), deliveryAgentController.getAllAgents);

// Only an ADMIN (or a role with 'deliveryAgent:manage') can CREATE, UPDATE, or DELETE agents.
router.post('/send-otp', auth, can('deliveryAgent:manage'), deliveryAgentController.sendAgentOnboardingOtp);
router.post('/verify-otp', auth, can('deliveryAgent:manage'), deliveryAgentController.verifyAgentOnboardingOtp);
router.post('/create', auth, can('deliveryAgent:manage'), agentDocUpload, deliveryAgentController.createAgent);
router.put('/update/:agentId', auth, can('deliveryAgent:manage'), agentDocUpload, deliveryAgentController.updateAgent);
router.patch('/approve/:agentId', auth, can('deliveryAgent:manage'), deliveryAgentController.approveOrRejectAgent);
router.post('/action/:agentId', auth, can('deliveryAgent:manage'), deliveryAgentController.approveOrRejectAgent);
router.patch('/toggle-status/:agentId', auth, can('deliveryAgent:manage'), deliveryAgentController.toggleAgentStatus);
router.delete('/delete/:agentId', auth, can('deliveryAgent:manage'), deliveryAgentController.deleteAgent);

module.exports = router;
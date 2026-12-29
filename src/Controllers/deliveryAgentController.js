const db = require('../../db');
const DeliveryAgent = require('../Models/DeliveryAgent');
const bcrypt = require('bcrypt');
const onboardingAuthService = require('../Services/onboardingAuthService');
const saltRounds = 10; // Standard for bcrypt hashing

const extractAgentDocUrl = (req, fieldName) => {
    const file = req.files && req.files[fieldName] && req.files[fieldName][0];
    return file ? `/uploads/delivery-agents/${file.filename}` : null;
};

/**
 * GET / - Get all delivery agents for the management page
 */
exports.getAllAgents = async (req, res) => {
    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();
        const { activeOnly } = req.query;
        let query = `
            SELECT id, full_name, email, phone_number, alternate_phone, dob, current_address,
                   aadhaar_number, personal_photo_url, aadhaar_doc_url, serviceable_pincodes,
                   vehicle_owner_name, vehicle_number, vehicle_owner_mobile,
                   vehicle_front_image_url, vehicle_back_image_url, rc_doc_url, dl_doc_url,
                   IFNULL(approval_status, 'APPROVED') as approval_status, rejection_reason,
                   is_active, created_at, updated_at
            FROM delivery_agents
        `;
        const queryParams = [];

        if (activeOnly === 'true') {
            query += " WHERE is_active = 1 AND IFNULL(approval_status, 'APPROVED') = 'APPROVED'";
        }

        query += " ORDER BY created_at DESC";

        const [rows] = await db.query(query, queryParams);
        const agents = rows.map(agent => new DeliveryAgent(agent));
        res.status(200).json({ status: true, data: agents });
    } catch (error) {
        console.error("Error fetching delivery agents:", error);
        res.status(500).json({ status: false, message: "An error occurred." });
    }
};

exports.sendAgentOnboardingOtp = async (req, res) => {
    try {
        const result = await onboardingAuthService.sendOnboardingOtp({
            purpose: 'DELIVERY_AGENT_ONBOARD',
            phoneNumber: req.body.phoneNumber || req.body.phone_number,
        });
        return res.status(result.statusCode).json({
            status: result.ok,
            message: result.message,
        });
    } catch (error) {
        console.error("Error sending delivery agent onboarding OTP:", error);
        res.status(500).json({ status: false, message: "Failed to send OTP." });
    }
};

exports.verifyAgentOnboardingOtp = async (req, res) => {
    try {
        const result = await onboardingAuthService.verifyOnboardingOtp({
            purpose: 'DELIVERY_AGENT_ONBOARD',
            phoneNumber: req.body.phoneNumber || req.body.phone_number,
            otp: req.body.otp,
        });
        return res.status(result.statusCode).json({
            status: result.ok,
            message: result.message,
            verificationToken: result.verificationToken || null,
        });
    } catch (error) {
        console.error("Error verifying delivery agent onboarding OTP:", error);
        res.status(500).json({ status: false, message: "Failed to verify OTP." });
    }
};

/**
 * POST /create - Register a new delivery agent (Created as PENDING & Inactive until Admin verifies docs and approves)
 */
exports.createAgent = async (req, res) => {
    const {
        fullName, dob, currentAddress, email, phoneNumber, alternatePhone,
        aadhaarNumber, serviceablePincodes,
        vehicleOwnerName, vehicleNumber, vehicleOwnerMobile,
        password, otp, otpVerificationToken
    } = req.body;

    const cleanPhone = onboardingAuthService.normalizePhone(phoneNumber);
    const cleanAltPhone = alternatePhone ? onboardingAuthService.normalizePhone(alternatePhone) : null;
    const cleanEmail = onboardingAuthService.normalizeEmail(email);
    const cleanAadhaar = String(aadhaarNumber || '').replace(/\D/g, '');

    if (!fullName || !dob || !currentAddress || !cleanPhone || !password || !serviceablePincodes) {
        return res.status(400).json({
            status: false,
            message: "Full Name, DOB, Current Address, Email, Mobile No, Password, Aadhaar No, and Service Area Pincode are required."
        });
    }
    if (!onboardingAuthService.isValidEmail(cleanEmail)) {
        return res.status(400).json({ status: false, message: "A valid Email ID is required." });
    }
    if (!/^[0-9]{12}$/.test(cleanAadhaar)) {
        return res.status(400).json({ status: false, message: "Please enter a valid 12-digit Aadhaar Number." });
    }

    const personalPhotoUrl = extractAgentDocUrl(req, 'personal_photo');
    const aadhaarDocUrl = extractAgentDocUrl(req, 'aadhaar_doc');
    const vehicleFrontImageUrl = extractAgentDocUrl(req, 'vehicle_front_image');
    const vehicleBackImageUrl = extractAgentDocUrl(req, 'vehicle_back_image');
    const rcDocUrl = extractAgentDocUrl(req, 'rc_doc');
    const dlDocUrl = extractAgentDocUrl(req, 'dl_doc');

    if (!personalPhotoUrl || !aadhaarDocUrl) {
        return res.status(400).json({
            status: false,
            message: "Personal Photo and Aadhaar Card (JPEG/PNG) uploads are compulsory."
        });
    }

    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();

        const [dupCheck] = await db.query(
            "SELECT id, email, phone_number FROM delivery_agents WHERE LOWER(TRIM(email)) = ? OR phone_number = ? LIMIT 1",
            [cleanEmail, cleanPhone]
        );
        if (dupCheck.length > 0) {
            return res.status(409).json({
                status: false,
                message: "A delivery agent with this email or mobile number already exists."
            });
        }

        const otpCheck = await onboardingAuthService.consumeVerifiedOnboardingOtp({
            purpose: 'DELIVERY_AGENT_ONBOARD',
            phoneNumber: cleanPhone,
            verificationToken: otpVerificationToken,
            otp,
        });
        if (!otpCheck.ok) {
            return res.status(otpCheck.statusCode).json({ status: false, message: otpCheck.message });
        }

        const hashedPassword = await bcrypt.hash(password, saltRounds);

        const query = `
            INSERT INTO delivery_agents (
                full_name, email, phone_number, alternate_phone, dob, current_address,
                aadhaar_number, personal_photo_url, aadhaar_doc_url, serviceable_pincodes,
                vehicle_owner_name, vehicle_number, vehicle_owner_mobile,
                vehicle_front_image_url, vehicle_back_image_url, rc_doc_url, dl_doc_url,
                password, approval_status, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0)
        `;
        const [result] = await db.query(query, [
            fullName.trim(),
            cleanEmail,
            cleanPhone,
            cleanAltPhone,
            String(dob).trim(),
            String(currentAddress).trim(),
            cleanAadhaar,
            personalPhotoUrl,
            aadhaarDocUrl,
            String(serviceablePincodes).trim(),
            vehicleOwnerName ? String(vehicleOwnerName).trim() : null,
            vehicleNumber ? String(vehicleNumber).trim().toUpperCase() : null,
            vehicleOwnerMobile ? onboardingAuthService.normalizePhone(vehicleOwnerMobile) : null,
            vehicleFrontImageUrl,
            vehicleBackImageUrl,
            rcDocUrl,
            dlDocUrl,
            hashedPassword
        ]);

        await onboardingAuthService.sendAccountWelcomeEmail({
            roleLabel: 'Delivery Agent',
            name: fullName.trim(),
            email: cleanEmail,
            phoneNumber: cleanPhone,
            note: 'Your application and documents are currently PENDING Admin verification. Once approved, your account will become active for deliveries.'
        });

        res.status(201).json({
            status: true,
            message: "Delivery agent registered! Account is pending Admin document verification & approval.",
            agentId: result.insertId
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ status: false, message: "A delivery agent with this phone number already exists." });
        }
        console.error("Error creating delivery agent:", error);
        res.status(500).json({ status: false, message: error.message || "An error occurred." });
    }
};

/**
 * PUT /update/:agentId - Update an agent's personal details, vehicle details, and documents
 */
exports.updateAgent = async (req, res) => {
    const { agentId } = req.params;
    const {
        fullName, dob, currentAddress, email, phoneNumber, alternatePhone,
        aadhaarNumber, serviceablePincodes,
        vehicleOwnerName, vehicleNumber, vehicleOwnerMobile,
        password
    } = req.body;

    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();
        const fieldsToUpdate = [];
        const values = [];

        if (fullName) { fieldsToUpdate.push('full_name = ?'); values.push(fullName.trim()); }
        if (dob !== undefined && String(dob).trim() !== '') { fieldsToUpdate.push('dob = ?'); values.push(String(dob).trim()); }
        if (currentAddress !== undefined && String(currentAddress).trim() !== '') { fieldsToUpdate.push('current_address = ?'); values.push(String(currentAddress).trim()); }
        if (email !== undefined && String(email).trim() !== '') {
            const cleanEmail = onboardingAuthService.normalizeEmail(email);
            if (!onboardingAuthService.isValidEmail(cleanEmail)) {
                return res.status(400).json({ status: false, message: "Please provide a valid Email Address." });
            }
            fieldsToUpdate.push('email = ?');
            values.push(cleanEmail);
        }
        if (phoneNumber) { fieldsToUpdate.push('phone_number = ?'); values.push(onboardingAuthService.normalizePhone(phoneNumber)); }
        if (alternatePhone !== undefined) {
            fieldsToUpdate.push('alternate_phone = ?');
            values.push(alternatePhone ? onboardingAuthService.normalizePhone(alternatePhone) : null);
        }
        if (aadhaarNumber !== undefined && String(aadhaarNumber).trim() !== '') {
            const cleanAadhaar = String(aadhaarNumber).replace(/\D/g, '');
            if (!/^[0-9]{12}$/.test(cleanAadhaar)) {
                return res.status(400).json({ status: false, message: "Please enter a valid 12-digit Aadhaar Number." });
            }
            fieldsToUpdate.push('aadhaar_number = ?');
            values.push(cleanAadhaar);
        }
        if (serviceablePincodes !== undefined) {
            fieldsToUpdate.push('serviceable_pincodes = ?');
            values.push(serviceablePincodes ? String(serviceablePincodes).trim() : null);
        }
        if (vehicleOwnerName !== undefined) { fieldsToUpdate.push('vehicle_owner_name = ?'); values.push(vehicleOwnerName ? String(vehicleOwnerName).trim() : null); }
        if (vehicleNumber !== undefined) { fieldsToUpdate.push('vehicle_number = ?'); values.push(vehicleNumber ? String(vehicleNumber).trim().toUpperCase() : null); }
        if (vehicleOwnerMobile !== undefined) { fieldsToUpdate.push('vehicle_owner_mobile = ?'); values.push(vehicleOwnerMobile ? onboardingAuthService.normalizePhone(vehicleOwnerMobile) : null); }

        const docFieldMap = {
            personal_photo: 'personal_photo_url',
            aadhaar_doc: 'aadhaar_doc_url',
            vehicle_front_image: 'vehicle_front_image_url',
            vehicle_back_image: 'vehicle_back_image_url',
            rc_doc: 'rc_doc_url',
            dl_doc: 'dl_doc_url',
        };
        for (const [uploadField, dbColumn] of Object.entries(docFieldMap)) {
            const url = extractAgentDocUrl(req, uploadField);
            if (url) {
                fieldsToUpdate.push(`${dbColumn} = ?`);
                values.push(url);
            }
        }

        if (password && String(password).trim().length >= 6) {
            const hashedPassword = await bcrypt.hash(String(password).trim(), saltRounds);
            fieldsToUpdate.push('password = ?');
            values.push(hashedPassword);
        }

        if (fieldsToUpdate.length === 0) {
            return res.status(400).json({ status: false, message: "No fields provided to update." });
        }

        values.push(agentId);
        const query = `UPDATE delivery_agents SET ${fieldsToUpdate.join(', ')} WHERE id = ?`;

        const [result] = await db.query(query, values);
        if (result.affectedRows === 0) {
            return res.status(404).json({ status: false, message: "Delivery agent not found." });
        }
        res.status(200).json({ status: true, message: "Agent details updated successfully." });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ status: false, message: "This phone number or email is already in use by another agent." });
        }
        console.error("Error updating agent:", error);
        res.status(500).json({ status: false, message: "An error occurred." });
    }
};

/**
 * PATCH /approve/:agentId - Admin approves or rejects a Delivery Agent after document verification
 */
exports.approveOrRejectAgent = async (req, res) => {
    const { agentId } = req.params;
    const status = String(req.body.status || '').trim().toUpperCase();
    const reason = String(req.body.reason || '').trim();

    if (status !== 'APPROVED' && status !== 'REJECTED') {
        return res.status(400).json({ status: false, message: "Status must be APPROVED or REJECTED." });
    }

    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();
        const [rows] = await db.query("SELECT id, full_name, email FROM delivery_agents WHERE id = ? LIMIT 1", [agentId]);
        if (rows.length === 0) {
            return res.status(404).json({ status: false, message: "Delivery agent not found." });
        }

        const isActive = status === 'APPROVED' ? 1 : 0;
        await db.query(
            "UPDATE delivery_agents SET approval_status = ?, is_active = ?, rejection_reason = ? WHERE id = ?",
            [status, isActive, status === 'REJECTED' ? (reason || 'Document verification failed') : null, agentId]
        );

        await onboardingAuthService.sendDeliveryAgentApprovalEmail({
            fullName: rows[0].full_name,
            email: rows[0].email,
            status,
            reason
        });

        res.status(200).json({
            status: true,
            message: status === 'APPROVED'
                ? "Delivery agent approved and activated for deliveries!"
                : "Delivery agent application rejected."
        });
    } catch (error) {
        console.error("Error approving/rejecting agent:", error);
        res.status(500).json({ status: false, message: "Failed to update approval status." });
    }
};

/**
 * PATCH /toggle-status/:agentId - Activate or deactivate an approved agent
 */
exports.toggleAgentStatus = async (req, res) => {
    const { agentId } = req.params;
    const { isActive } = req.body;

    if (typeof isActive !== 'boolean') {
        return res.status(400).json({ status: false, message: "A valid 'isActive' status (true or false) is required." });
    }

    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();
        const [rows] = await db.query("SELECT IFNULL(approval_status, 'APPROVED') as approval_status FROM delivery_agents WHERE id = ?", [agentId]);
        if (rows.length === 0) {
            return res.status(404).json({ status: false, message: "Delivery agent not found." });
        }
        if (isActive && rows[0].approval_status !== 'APPROVED') {
            return res.status(400).json({
                status: false,
                message: "Please verify documents and approve this delivery agent before activating."
            });
        }

        await db.query("UPDATE delivery_agents SET is_active = ? WHERE id = ?", [isActive, agentId]);
        res.status(200).json({ status: true, message: `Agent status updated to ${isActive ? 'Active' : 'Inactive'}.` });
    } catch (error) {
        console.error("Error updating agent status:", error);
        res.status(500).json({ status: false, message: "An error occurred." });
    }
};

/**
 * DELETE /delete/:agentId - Delete an agent
 */
exports.deleteAgent = async (req, res) => {
    const { agentId } = req.params;
    try {
        const query = "DELETE FROM delivery_agents WHERE id = ?";
        const [result] = await db.query(query, [agentId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ status: false, message: "Delivery agent not found." });
        }
        res.status(200).json({ status: true, message: "Delivery agent deleted successfully." });
    } catch (error) {
        // This handles if you try to delete an agent who is assigned to an active order
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(400).json({ status: false, message: 'Cannot delete this agent as they are assigned to one or more orders.' });
        }
        console.error("Error deleting agent:", error);
        res.status(500).json({ status: false, message: "An error occurred." });
    }
};
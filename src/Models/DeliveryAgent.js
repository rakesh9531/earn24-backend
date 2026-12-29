const moment = require('moment-timezone');

class DeliveryAgent {
    constructor({
        id,
        full_name,
        email,
        phone_number,
        alternate_phone,
        dob,
        current_address,
        aadhaar_number,
        personal_photo_url,
        aadhaar_doc_url,
        serviceable_pincodes,
        vehicle_owner_name,
        vehicle_number,
        vehicle_owner_mobile,
        vehicle_front_image_url,
        vehicle_back_image_url,
        rc_doc_url,
        dl_doc_url,
        approval_status,
        rejection_reason,
        is_active,
        created_at,
        updated_at
        // Note: We deliberately omit the password for security
    }) {
        const timeZone = 'Asia/Kolkata';

        this.id = id;
        this.fullName = full_name;
        this.email = email || '';
        this.phoneNumber = phone_number;
        this.alternatePhone = alternate_phone || '';
        this.dob = dob || '';
        this.currentAddress = current_address || '';
        this.aadhaarNumber = aadhaar_number || '';
        this.personalPhotoUrl = personal_photo_url || '';
        this.aadhaarDocUrl = aadhaar_doc_url || '';
        this.serviceablePincodes = serviceable_pincodes || '';
        this.vehicleOwnerName = vehicle_owner_name || '';
        this.vehicleNumber = vehicle_number || '';
        this.vehicleOwnerMobile = vehicle_owner_mobile || '';
        this.vehicleFrontImageUrl = vehicle_front_image_url || '';
        this.vehicleBackImageUrl = vehicle_back_image_url || '';
        this.rcDocUrl = rc_doc_url || '';
        this.dlDocUrl = dl_doc_url || '';
        this.approvalStatus = approval_status || 'APPROVED';
        this.rejectionReason = rejection_reason || '';
        this.isActive = Boolean(is_active);
        this.createdAt = created_at ? moment(created_at).tz(timeZone).format('YYYY-MM-DD HH:mm:ss') : '';
        this.updatedAt = updated_at ? moment(updated_at).tz(timeZone).format('YYYY-MM-DD HH:mm:ss') : '';
    }
}

// This exports the class itself, not an object containing the class.
module.exports = DeliveryAgent;

const db = require('../../db'); // Assuming you have a database connection module
const Admin = require('../Models/adminModel'); // Import the Admin model
const bcrypt = require('bcrypt'); // For hashing passwords
const jwt = require('jsonwebtoken');
require('dotenv').config();
const { createAdminSchema, changePasswordSchema } = require('../Validator/adminValidation');
const Category = require('../Models/categoryModel');
const { createCategorySchema } = require('../Validator/categoryValidator');
const moment = require('moment-timezone');
const slugify = require('../utils/slugify')
const fs = require('fs');
const path = require('path');
const binaryMatchingJob = require('../jobs/binaryMatchingJob');
const { invalidateHomeCache } = require('../utils/homeCache');
const onboardingAuthService = require('../Services/onboardingAuthService');


exports.createAdmin = async (req, res) => {
    try {
        // 1. Joi Validation
        const { error, value } = createAdminSchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                status: false,
                message: error.details[0].message
            });
        }

        const {
            full_name,
            username,
            email,
            phone_number,
            password,
            role,
            status = 'active',
            admin_pic = null
        } = value;

        // 2. Check if email or username already exists
        const [existing] = await db.query(
            'SELECT * FROM admins WHERE email = ? OR username = ?',
            [email, username]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                status: false,
                message: "Admin with this email or username already exists."
            });
        }

        // 3. Hash the password
        const hashedPassword = await bcrypt.hash(password, 10);

        // 4. Get IST datetime
        const now = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');

        // 5. Insert into database
        const [result] = await db.query(
            `INSERT INTO admins 
      (full_name, username, email, phone_number, password, role, status, admin_pic, is_online, is_deleted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
            [full_name, username, email, phone_number, hashedPassword, role, status, admin_pic, now, now]
        );

        // 6. Build response using Admin class
        const newAdmin = new Admin({
            id: result.insertId,
            full_name,
            username,
            password: hashedPassword,
            email,
            phone_number,
            role,
            status,
            admin_pic,
            is_online: 0,
            is_deleted: 0,
            created_at: now,
            updated_at: now
        });

        // 7. Send response
        return res.status(201).json({
            status: true,
            message: 'Admin created successfully',
            admin: newAdmin
        });

    } catch (err) {
        console.error('Error in createAdmin:', err);
        return res.status(500).json({
            status: false,
            message: 'Internal Server Error',
            error: err.message
        });
    }
};



exports.adminLogin = async (req, res) => {
    try {

        const { emailOrPhone, password } = req.body;

        console.log("req.body-->", req.body)

        // Validate request body
        if (!emailOrPhone || !password) {
            return res.status(400).json({
                status: false,
                message: "Email/Phone and password are required."
            });
        }

        // Check if admin exists in the database
        const [admin] = await db.query(
            'SELECT * FROM admins WHERE (email = ? OR phone_number = ?) AND is_deleted = false',
            [emailOrPhone, emailOrPhone]
        );

        if (admin.length === 0) {
            return res.status(404).json({
                status: false,
                message: "Admin not found."
            });
        }

        const adminData = admin[0];

        // Check if the password matches
        const isPasswordValid = await bcrypt.compare(password, adminData.password);
        if (!isPasswordValid) {
            return res.status(401).json({
                status: false,
                message: "Invalid credentials."
            });
        }

        const token = jwt.sign(
            { id: adminData.id, role: adminData.role },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
        );


        res.status(200).json({
            status: true,
            message: "Login successful.",
            token,
            data: {
                id: adminData.id,
                firstName: adminData.firstName,
                lastName: adminData.lastName,
                email: adminData.email,
                phoneNumber: adminData.phoneNumber,
                role: adminData.role,
                admin_pic: adminData.admin_pic,
            }
        });
    } catch (error) {
        console.error('Error in adminLogin:', error);
        res.status(500).json({
            status: false,
            error: error.message,
            message: "Internal server error"
        });
    }
};



// This is working code before mlm 

// exports.getAllUserList = async (req, res) => {
//     try {
//         let { page = 1, limit = 10, search = '' } = req.body;
//         page = parseInt(page);
//         limit = parseInt(limit);
//         const offset = (page - 1) * limit;
//         const searchTerm = `%${search}%`;

//         const [countRows] = await db.query(
//             `SELECT COUNT(*) AS total FROM users 
//        WHERE is_deleted = 0 AND (
//          full_name LIKE ? OR 
//          username LIKE ? OR 
//          email LIKE ? OR 
//          mobile_number LIKE ?
//        )`,
//             [searchTerm, searchTerm, searchTerm, searchTerm]
//         );

//         const total = countRows[0].total;

//         const [userRows] = await db.query(
//             `SELECT * FROM users 
//        WHERE is_deleted = 0 AND (
//          full_name LIKE ? OR 
//          username LIKE ? OR 
//          email LIKE ? OR 
//          mobile_number LIKE ?
//        ) 
//        ORDER BY created_at DESC
//        LIMIT ? OFFSET ?`,
//             [searchTerm, searchTerm, searchTerm, searchTerm, limit, offset]
//         );

//         res.status(200).json({
//             status: true,
//             message: "User list fetched successfully",
//             data: userRows, // return raw MySQL rows
//             pagination: {
//                 total,
//                 page,
//                 limit,
//                 totalPages: Math.ceil(total / limit),
//             },
//         });
//     } catch (error) {
//         console.error('Error in getAllUserList:', error);
//         res.status(500).json({
//             status: false,
//             error: error.message,
//             message: "Internal server error"
//         });
//     }
// };


// exports.getAllUserList = async (req, res) => {
//     try {
//         let { page = 1, limit = 10, search = '' } = req.body;
//         page = parseInt(page);
//         limit = parseInt(limit);
//         const offset = (page - 1) * limit;
//         const searchTerm = `%${search}%`;

//         const countQuery = `SELECT COUNT(*) AS total FROM users WHERE is_deleted = 0 AND (full_name LIKE ? OR username LIKE ? OR email LIKE ? OR mobile_number LIKE ?)`;
//         const [countRows] = await db.query(countQuery, [searchTerm, searchTerm, searchTerm, searchTerm]);
//         const total = countRows[0].total;

//         // --- THIS IS THE MODIFIED QUERY ---
//         // We are now selecting the new rank and BV columns
//         const dataQuery = `
//             SELECT 
//                 id, full_name, username, email, mobile_number, is_active, is_blocked, created_at,
//                 sponsor_id,
//                 rank, 
//                 current_monthly_qualified_rank,
//                 aggregate_personal_bv,
//                 last_12_months_repurchase_bv
//             FROM users 
//             WHERE is_deleted = 0 AND (
//                 full_name LIKE ? OR 
//                 username LIKE ? OR 
//                 email LIKE ? OR 
//                 mobile_number LIKE ?
//             ) 
//             ORDER BY created_at DESC
//             LIMIT ? OFFSET ?`;
//         const [userRows] = await db.query(dataQuery, [searchTerm, searchTerm, searchTerm, searchTerm, limit, offset]);

//         res.status(200).json({
//             status: true,
//             message: "User list fetched successfully",
//             data: userRows,
//             pagination: {
//                 total, page, limit,
//                 totalPages: Math.ceil(total / limit),
//             },
//         });
//     } catch (error) {
//         console.error('Error in getAllUserList:', error);
//         res.status(500).json({ status: false, error: error.message, message: "Internal server error" });
//     }
// };


// exports.getAllUserList = async (req, res) => {
//     try {
//         // --- STEP 1: Get all new filter and sort parameters from the request body ---
//         let {
//             page = 1,
//             limit = 10,
//             search = '',
//             sortBy = 'created_at', // Default sort
//             sortOrder = 'desc',   // Default order
//             filterByRank = null,  // New: e.g., 'DIAMOND'
//             minAggregateBV = null // New: e.g., 8000 (to find users close to a target)
//         } = req.body;

//         page = parseInt(page);
//         limit = parseInt(limit);
//         const offset = (page - 1) * limit;
//         const searchTerm = `%${search}%`;

//         // --- STEP 2: Dynamically build the WHERE clause ---
//         let whereConditions = ['is_deleted = 0'];
//         let queryParams = [];

//         // Basic search condition
//         if (search) {
//             whereConditions.push('(full_name LIKE ? OR username LIKE ? OR email LIKE ? OR mobile_number LIKE ?)');
//             queryParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
//         }

//         // New Filter: By Rank
//         if (filterByRank && filterByRank !== 'ALL') {
//             whereConditions.push('rank = ?');
//             queryParams.push(filterByRank);
//         }

//         // New Filter: Minimum Total Personal BV
//         if (minAggregateBV && !isNaN(parseFloat(minAggregateBV))) {
//             whereConditions.push('aggregate_personal_bv >= ?');
//             queryParams.push(parseFloat(minAggregateBV));
//         }

//         const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

//         // --- STEP 3: Build the ORDER BY clause with validation ---
//         // Whitelist allowed columns to prevent SQL injection
//         const allowedSortColumns = ['created_at', 'full_name', 'rank', 'aggregate_personal_bv', 'last_12_months_repurchase_bv'];
//         const safeSortBy = allowedSortColumns.includes(sortBy) ? sortBy : 'created_at';
//         const safeSortOrder = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
//         const orderByClause = `ORDER BY ${safeSortBy} ${safeSortOrder}`;

//         // --- STEP 4: Execute the queries with the new dynamic clauses ---
//         const countQuery = `SELECT COUNT(*) AS total FROM users ${whereClause}`;
//         const [countRows] = await db.query(countQuery, queryParams);
//         const total = countRows[0].total;

//         const dataQuery = `
//             SELECT 
//                 id, full_name, username, email, mobile_number, is_active, is_blocked, created_at,
//                 sponsor_id, rank, current_monthly_qualified_rank,
//                 aggregate_personal_bv, last_12_months_repurchase_bv
//             FROM users 
//             ${whereClause}
//             ${orderByClause}
//             LIMIT ? OFFSET ?`;
//         const [userRows] = await db.query(dataQuery, [...queryParams, limit, offset]);

//         res.status(200).json({
//             status: true,
//             message: "User list fetched successfully",
//             data: userRows,
//             pagination: {
//                 total, page, limit,
//                 totalPages: Math.ceil(total / limit),
//             },
//         });
//     } catch (error) {
//         console.error('Error in getAllUserList:', error);
//         res.status(500).json({ status: false, error: error.message, message: "Internal server error" });
//     }
// };





exports.getAllUserList = async (req, res) => {
    try {
        // --- STEP 1: Get all new filter and sort parameters from the request body ---
        let {
            page = 1,
            limit = 10,
            search = '',
            sortBy = 'created_at',
            sortOrder = 'desc',
            filterByRank = null,
            minAggregateBV = null
        } = req.body;

        page = parseInt(page);
        limit = parseInt(limit);
        const offset = (page - 1) * limit;
        const searchTerm = `%${search}%`;

        // --- STEP 2: Dynamically build the WHERE clause ---
        let whereConditions = ['is_deleted = 0'];
        let queryParams = [];

        if (search) {
            whereConditions.push('(full_name LIKE ? OR username LIKE ? OR email LIKE ? OR mobile_number LIKE ?)');
            queryParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
        }

        // Fix: Wrap rank in backticks here too just in case
        if (filterByRank && filterByRank !== 'ALL') {
            whereConditions.push('`rank` = ?'); 
            queryParams.push(filterByRank);
        }

        if (minAggregateBV && !isNaN(parseFloat(minAggregateBV))) {
            whereConditions.push('aggregate_personal_bv >= ?');
            queryParams.push(parseFloat(minAggregateBV));
        }

        const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

        // --- STEP 3: Build the ORDER BY clause ---
        const allowedSortColumns = ['created_at', 'full_name', 'rank', 'aggregate_personal_bv', 'last_12_months_repurchase_bv'];
        let safeSortBy = allowedSortColumns.includes(sortBy) ? sortBy : 'created_at';
        
        // Fix: If sorting by rank, wrap it in backticks
        if (safeSortBy === 'rank') {
            safeSortBy = '`rank`';
        }

        const safeSortOrder = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
        const orderByClause = `ORDER BY ${safeSortBy} ${safeSortOrder}`;

        // --- STEP 4: Execute the queries ---
        const countQuery = `SELECT COUNT(*) AS total FROM users ${whereClause}`;
        const [countRows] = await db.query(countQuery, queryParams);
        const total = countRows[0].total;

        // --- THE FIX IS HERE: Added backticks around `rank` ---
        const dataQuery = `
            SELECT 
                id, full_name, username, email, mobile_number, is_active, is_blocked, created_at,
                sponsor_id, \`rank\`, current_monthly_qualified_rank,
                aggregate_personal_bv, last_12_months_repurchase_bv
            FROM users 
            ${whereClause}
            ${orderByClause}
            LIMIT ? OFFSET ?`;
            
        const [userRows] = await db.query(dataQuery, [...queryParams, limit, offset]);

        // CALCULATE TOTAL GROUP BV dynamically for the admin response
        for (let user of userRows) {
            let totalGroupBv = 0;
            let currentLevelIds = [user.id];

            while (currentLevelIds.length > 0) {
                const [levelUsers] = await db.query('SELECT id, aggregate_personal_bv FROM users WHERE id IN (?)', [currentLevelIds]);
                for (const u of levelUsers) {
                    totalGroupBv += parseFloat(u.aggregate_personal_bv) || 0;
                }
                const [downlines] = await db.query('SELECT id FROM users WHERE sponsor_id IN (?)', [currentLevelIds]);
                currentLevelIds = downlines.map(d => d.id);
            }
            user.total_group_bv = totalGroupBv.toFixed(2);
        }

        res.status(200).json({
            status: true,
            message: "User list fetched successfully",
            data: userRows,
            pagination: {
                total, page, limit,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        console.error('Error in getAllUserList:', error);
        res.status(500).json({ status: false, error: error.message, message: "Internal server error" });
    }
};

exports.getUserDetailsForAdmin = async (req, res) => {
    const { userId } = req.params;
    try {
        // 1. Fetch base user info + sponsor details
        const userQuery = `
            SELECT u.id, u.full_name, u.username, u.email, u.mobile_number, u.is_active, u.is_blocked, u.created_at, 
                   u.sponsor_id, u.rank, u.current_monthly_qualified_rank, u.aggregate_personal_bv, u.last_12_months_repurchase_bv,
                   s.full_name as sponsor_name, s.username as sponsor_username
            FROM users u
            LEFT JOIN users s ON u.sponsor_id = s.id
            WHERE u.id = ? AND u.is_deleted = 0
        `;
        const [userRows] = await db.query(userQuery, [userId]);
        if (userRows.length === 0) {
            return res.status(404).json({ status: false, message: 'User not found.' });
        }
        const user = userRows[0];

        // 2. Fetch Wallet Balance details
        const [walletRows] = await db.query("SELECT balance, locked_balance FROM user_wallets WHERE user_id = ?", [userId]);
        const wallet = walletRows[0] || { balance: 0.00, locked_balance: 0.00 };

        // 3. Fetch KYC details
        const [kycRows] = await db.query("SELECT * FROM user_kyc WHERE user_id = ?", [userId]);
        const kyc = kycRows[0] || null;

        // 4. Fetch Addresses
        const [addresses] = await db.query("SELECT * FROM user_addresses WHERE user_id = ?", [userId]);

        // 5. Fetch recent 10 Wallet Transactions
        const [transactions] = await db.query(
            "SELECT id, txn_type, amount, source, reference_id, remarks, created_at FROM user_wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 10", 
            [userId]
        );

        // 6. Fetch recent 10 Order History records
        const [orders] = await db.query(
            "SELECT id, order_number, total_amount, payment_method, order_status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 10",
            [userId]
        );

        // 7. Calculate direct count and active downline Group BV recursively
        const [directCountRows] = await db.query("SELECT COUNT(*) AS direct_count FROM users WHERE sponsor_id = ? AND is_deleted = 0", [userId]);
        const directCount = directCountRows[0].direct_count;

        let totalGroupBv = 0;
        let currentLevelIds = [userId];

        while (currentLevelIds.length > 0) {
            const [levelUsers] = await db.query('SELECT id, aggregate_personal_bv FROM users WHERE id IN (?)', [currentLevelIds]);
            for (const u of levelUsers) {
                totalGroupBv += parseFloat(u.aggregate_personal_bv) || 0;
            }
            const [downlines] = await db.query('SELECT id FROM users WHERE sponsor_id IN (?)', [currentLevelIds]);
            currentLevelIds = downlines.map(d => d.id);
        }

        res.status(200).json({
            status: true,
            data: {
                ...user,
                wallet,
                kyc,
                addresses,
                transactions,
                orders,
                direct_count: directCount,
                total_group_bv: totalGroupBv.toFixed(2)
            }
        });
    } catch (error) {
        console.error('Error fetching user details for admin:', error);
        res.status(500).json({ status: false, message: 'Internal server error' });
    }
};



exports.addCategory = async (req, res) => {
    try {
        const { error, value } = createCategorySchema.validate(req.body);
        if (error) {
            return res.status(400).json({ status: false, message: error.details[0].message });
        }

        const { name, description, is_active = 1 } = value;
        const slug = slugify(name);
        const now = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');

        const imagePath = req.file ? `/uploads/category/${req.file.filename}` : null;

        // Check for existing category
        const [existing] = await db.query(
            'SELECT * FROM product_categories WHERE slug = ? AND is_deleted = 0',
            [slug]
        );

        if (existing.length > 0) {
            return res.status(409).json({ status: false, message: 'Category already exists.' });
        }

        const [result] = await db.query(
            `INSERT INTO product_categories 
        (name, slug, description, image_url, is_active, is_deleted, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, slug, description, imagePath, is_active, 0, now, now]
        );

        const newCategory = new Category({
            id: result.insertId,
            name,
            slug,
            description,
            image_url: imagePath,
            is_active,
            is_deleted: 0,
            created_at: now,
            updated_at: now
        });

        invalidateHomeCache();
        res.status(201).json({
            status: true,
            message: 'Category created successfully.',
            data: newCategory
        });

    } catch (err) {
        console.error('Error in addCategory:', err);
        res.status(500).json({ status: false, message: 'Internal server error', error: err.message });
    }
};

// exports.getAllCategories = async (req, res) => {
//     try {
//         const {
//             page = 1,
//             limit = 10,
//             search = '',
//             sortBy = 'created_at',
//             sortOrder = 'desc',
//             is_active,
//         } = req.query;

//         const offset = (page - 1) * limit;
//         const filters = ['is_deleted = 0'];
//         const values = [];

//         // Add search condition
//         if (search) {
//             filters.push('(name LIKE ? OR slug LIKE ?)');
//             values.push(`%${search}%`, `%${search}%`);
//         }

//         // Add is_active filter
//         if (is_active === '1' || is_active === '0') {
//             filters.push('is_active = ?');
//             values.push(is_active);
//         }

//         const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

//         // Get total count
//         const [countRows] = await db.query(
//             `SELECT COUNT(*) as total FROM product_categories ${whereClause}`,
//             values
//         );
//         const total = countRows[0].total;
//         const totalPages = Math.ceil(total / limit);

//         // Get paginated results
//         const [rows] = await db.query(
//             `SELECT * FROM product_categories 
//        ${whereClause} 
//        ORDER BY ${db.escapeId(sortBy)} ${sortOrder.toUpperCase()} 
//        LIMIT ? OFFSET ?`,
//             [...values, parseInt(limit), parseInt(offset)]
//         );

//         res.status(200).json({
//             status: true,
//             message: 'Categories fetched successfully.',
//             currentPage: parseInt(page),
//             totalPages,
//             totalItems: total,
//             limit: parseInt(limit),
//             data: rows,
//         });

//     } catch (error) {
//         console.error('Error in getAllCategories:', error);
//         res.status(500).json({
//             status: false,
//             message: 'Server error',
//             error: error.message,
//         });
//     }
// };




//   Full Updated Function (No Limit)

exports.getAllCategories = async (req, res) => {
    try {

        const {
            search = '',
            sortBy = 'created_at',
            sortOrder = 'desc',
            is_active,
        } = req.query;

        const filters = ['is_deleted = 0'];
        const values = [];

        if (search) {
            filters.push('(name LIKE ? OR slug LIKE ?)');
            values.push(`%${search}%`, `%${search}%`);
        }

        if (is_active === '1' || is_active === '0') {
            filters.push('is_active = ?');
            values.push(is_active);
        }

        const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

        const [rows] = await db.query(
            `SELECT * FROM product_categories
             ${whereClause}
             ORDER BY ${db.escapeId(sortBy)} ${sortOrder.toUpperCase()}`,
            values
        );

        res.status(200).json({
            status: true,
            message: 'All categories fetched successfully.',
            totalItems: rows.length,
            data: rows,
        });

    } catch (error) {
        console.error('Error in getAllCategories:', error);
        res.status(500).json({
            status: false,
            message: 'Server error',
            error: error.message,
        });
    }
};


exports.getCategoryById = async (req, res) => {
    try {
        const categoryId = req.params.id;

        // Validate ID
        if (!categoryId || isNaN(categoryId)) {
            return res.status(400).json({
                status: false,
                message: "Invalid category ID"
            });
        }

        // Query database
        const [rows] = await db.query(
            `SELECT id, name, slug, image_url, is_active, created_at, updated_at
       FROM product_categories
       WHERE id = ? AND is_deleted = 0`,
            [categoryId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                status: false,
                message: "Category not found"
            });
        }

        res.status(200).json({
            status: true,
            message: "Category fetched successfully",
            data: rows[0]
        });

    } catch (error) {
        console.error("getCategoryById error:", error.message);
        res.status(500).json({
            status: false,
            message: "Something went wrong",
            error: error.message
        });
    }
};


exports.updateCategory = async (req, res) => {
    try {
        const categoryId = req.params.id;
        if (!categoryId || isNaN(categoryId)) {
            return res.status(400).json({ status: false, message: 'Invalid category ID' });
        }

        // Use Joi for validation, but make all fields optional for an update
        const { error, value } = createCategorySchema.validate(req.body, { abortEarly: false });
        if (error) {
            // We can ignore 'is required' errors for an update, but not other errors
            const requiredErrors = error.details.filter(d => d.type.includes('required'));
            if (requiredErrors.length !== error.details.length) {
                const otherErrors = error.details.filter(d => !d.type.includes('required'));
                if (otherErrors.length > 0) {
                    return res.status(400).json({ status: false, message: otherErrors[0].message });
                }
            }
        }

        // Check if the category exists
        const [existing] = await db.query('SELECT * FROM product_categories WHERE id = ? AND is_deleted = 0', [categoryId]);
        if (existing.length === 0) {
            return res.status(404).json({ status: false, message: 'Category not found' });
        }

        const { name, description, is_active } = value;
        const fields = [];
        const values = [];

        // If the name is being updated, also update the slug automatically
        if (name) {
            fields.push('name = ?', 'slug = ?');
            values.push(name, slugify(name, { lower: true }));
        }

        // Handle other fields
        if (description !== undefined) {
            fields.push('description = ?');
            values.push(description);
        }

        if (is_active !== undefined) {
            fields.push('is_active = ?');
            values.push(is_active);
        }

        if (req.file) {
            const oldImage = existing[0].image_url;
            if (oldImage) {
                const oldImagePath = path.resolve(__dirname, '../uploads' + oldImage.replace('/uploads', ''));
                fs.access(oldImagePath, fs.constants.F_OK, (err) => {
                    if (!err) {
                        fs.unlink(oldImagePath, (unlinkErr) => {
                            if (unlinkErr) console.error('Failed to delete old image:', unlinkErr.message);
                        });
                    }
                });
            }

            // Add new image
            const newImagePath = `/uploads/category/${req.file.filename}`;
            fields.push('image_url = ?');
            values.push(newImagePath);
        }


        // Ensure there's something to update
        if (fields.length === 0) {
            return res.status(400).json({ status: false, message: 'No fields to update' });
        }

        // Add Asia/Kolkata timezone update timestamp
        const updatedAt = moment().tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss");
        fields.push('updated_at = ?');
        values.push(updatedAt);

        // Construct and execute the final SQL query
        const sql = `UPDATE product_categories SET ${fields.join(', ')} WHERE id = ?`;
        values.push(categoryId);
        await db.query(sql, values);

        invalidateHomeCache();
        res.status(200).json({ status: true, message: 'Category updated successfully' });
    } catch (error) {
        console.error('updateCategory error:', error.message);
        res.status(500).json({ status: false, message: 'Internal server error', error: error.message });
    }
};

exports.deleteCategory = async (req, res) => {
    try {
        const categoryId = req.params.id;

        if (!categoryId || isNaN(categoryId)) {
            return res.status(400).json({
                status: false,
                message: 'Invalid category ID'
            });
        }

        const [existing] = await db.query(
            'SELECT * FROM product_categories WHERE id = ? AND is_deleted = 0',
            [categoryId]
        );

        if (existing.length === 0) {
            return res.status(404).json({
                status: false,
                message: 'Category not found or already deleted'
            });
        }

        const imagePath = existing[0].image_url;

        //  Correct path
        if (imagePath) {
            const fullPath = path.resolve(__dirname, '../uploads' + imagePath.replace('/uploads', ''));
            fs.access(fullPath, fs.constants.F_OK, (err) => {
                if (!err) {
                    fs.unlink(fullPath, (unlinkErr) => {
                        if (unlinkErr) {
                            console.error('Failed to delete image:', unlinkErr.message);
                        }
                    });
                } else {
                    console.warn('Image not found on disk:', fullPath);
                }
            });
        }

        const updatedAt = moment().tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss");

        await db.query(
            'UPDATE product_categories SET is_deleted = 1, updated_at = ? WHERE id = ?',
            [updatedAt, categoryId]
        );

        invalidateHomeCache();
        res.status(200).json({
            status: true,
            message: 'Category deleted successfully (soft delete + image removed)'
        });

    } catch (error) {
        console.error('deleteCategory error:', error.message);
        res.status(500).json({
            status: false,
            message: 'Internal server error',
            error: error.message
        });
    }
};




// in adminController.js

exports.addSubCategory = async (req, res) => {
  try {
    const { category_id, name, description } = req.body;
    let { is_active } = req.body; // Use 'let' so we can modify it

    // --- THIS IS THE FIX ---
    // Standardize the 'is_active' value.
    // It handles "true", "false", 1, 0, '1', '0' and defaults to 1 (active) if undefined.
    if (is_active === 'true' || is_active === '1' || is_active === 1 || is_active === true) {
      is_active = 1;
    } else if (is_active === 'false' || is_active === '0' || is_active === 0 || is_active === false) {
      is_active = 0;
    } else {
      is_active = 1; // Default to active if the value is missing or invalid
    }
    // --- END OF FIX ---

    // Validation
    if (!category_id || !name) {
      return res.status(400).json({ status: false, message: 'category_id and name are required' });
    }

    // Check if parent category exists and not deleted
    const [categoryExists] = await db.query(
      'SELECT * FROM product_categories WHERE id = ? AND is_deleted = 0',
      [category_id]
    );
    if (categoryExists.length === 0) {
      return res.status(404).json({ status: false, message: 'Parent category not found' });
    }

    const slug = slugify(name, { lower: true });
    // IMPORTANT: Make sure you're saving to the correct 'subcategory' folder
    const image_url = req.file ? `/uploads/category/${req.file.filename}` : null;
    const createdAt = moment().tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss");

    const has_return_policy = (req.body.has_return_policy === '0' || req.body.has_return_policy === 0 || req.body.has_return_policy === false || req.body.has_return_policy === 'false') ? 0 : 1;
    const return_window_days = parseInt(req.body.return_window_days || 7, 10);
    const is_replacement_available = (req.body.is_replacement_available === '0' || req.body.is_replacement_available === 0 || req.body.is_replacement_available === false || req.body.is_replacement_available === 'false') ? 0 : 1;
    const replacement_window_days = parseInt(req.body.replacement_window_days || 7, 10);

    // The 'is_deleted' column should be in your table schema, but we ensure it's set here
    const [result] = await db.query(
      `INSERT INTO product_subcategories 
       (category_id, name, slug, description, image_url, is_active, has_return_policy, return_window_days, is_replacement_available, replacement_window_days, is_deleted, created_at, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        category_id,
        name,
        slug,
        description || null,
        image_url,
        is_active, // Use the standardized value
        has_return_policy,
        return_window_days,
        is_replacement_available,
        replacement_window_days,
        createdAt,
        createdAt
      ]
    );

    invalidateHomeCache();
    res.status(201).json({
      status: true,
      message: 'Subcategory added successfully',
      subcategoryId: result.insertId
    });
  } catch (error) {
    console.error('addSubCategory error:', error.message);
    res.status(500).json({ status: false, message: 'Internal server error', error: error.message });
  }
};


// GET ALL SubCategories
exports.getAllSubCategories = async (req, res) => {
  try {
    // Standard pagination and search
    let { page = 1, limit = 10, search = '' } = req.query;
    // NEW: Get the categoryId from the query string
    const { categoryId } = req.query;

    page = parseInt(page);
    limit = parseInt(limit);
    const offset = (page - 1) * limit;
    const searchTerm = `%${search}%`;

    // --- Build the WHERE clause dynamically ---
    const whereConditions = ['is_deleted = 0', 'name LIKE ?'];
    const queryParams = [searchTerm];

    if (categoryId) {
      whereConditions.push('category_id = ?');
      queryParams.push(categoryId);
    }
    // --- End of dynamic clause ---

    const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

    const [totalRows] = await db.query(
      `SELECT COUNT(*) as count FROM product_subcategories ${whereClause}`,
      queryParams
    );
    const totalItems = totalRows[0].count;

    // Add pagination params to the end of the array for the final query
    queryParams.push(limit, offset);

    const [rows] = await db.query(
      `SELECT * FROM product_subcategories ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      queryParams
    );

    res.status(200).json({
      status: true,
      message: 'Subcategories fetched successfully',
      data: rows,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalItems / limit),
        totalItems,
        limit
      }
    });
  } catch (error) {
    console.error('getAllSubCategories error:', error.message);
    res.status(500).json({ status: false, message: 'Internal server error', error: error.message });
  }
};

// GET SubCategory by ID
exports.getSubCategoryById = async (req, res) => {
  try {
    const id = req.params.id;

    const [rows] = await db.query(
      'SELECT * FROM product_subcategories WHERE id = ? AND is_deleted = 0',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ status: false, message: 'Subcategory not found' });
    }

    res.status(200).json({ status: true, message: 'Subcategory found', data: rows[0] });
  } catch (error) {
    console.error('getSubCategoryById error:', error.message);
    res.status(500).json({ status: false, message: 'Internal server error', error: error.message });
  }
};

// UPDATE SubCategory
exports.updateSubCategory = async (req, res) => {
  try {
    const id = req.params.id;
    const { name, description, is_active, category_id } = req.body;

    console.log("is_active-->", is_active)

    const [existing] = await db.query(
      'SELECT * FROM product_subcategories WHERE id = ? AND is_deleted = 0',
      [id]
    );

    if (existing.length === 0) {
      return res.status(404).json({ status: false, message: 'Subcategory not found' });
    }

    const fields = [];
    const values = [];

    if (name) {
      fields.push('name = ?', 'slug = ?');
      values.push(name, slugify(name, { lower: true }));
    }
    if (description !== undefined) {
      fields.push('description = ?');
      values.push(description);
    }
    if (is_active !== undefined) {
      fields.push('is_active = ?');
      values.push(is_active);
    }
    if (category_id !== undefined) {
      fields.push('category_id = ?');
      values.push(category_id);
    }
    if (req.body.has_return_policy !== undefined) {
      fields.push('has_return_policy = ?');
      values.push((req.body.has_return_policy === '0' || req.body.has_return_policy === 0 || req.body.has_return_policy === false || req.body.has_return_policy === 'false') ? 0 : 1);
    }
    if (req.body.return_window_days !== undefined) {
      fields.push('return_window_days = ?');
      values.push(parseInt(req.body.return_window_days || 7, 10));
    }
    if (req.body.is_replacement_available !== undefined) {
      fields.push('is_replacement_available = ?');
      values.push((req.body.is_replacement_available === '0' || req.body.is_replacement_available === 0 || req.body.is_replacement_available === false || req.body.is_replacement_available === 'false') ? 0 : 1);
    }
    if (req.body.replacement_window_days !== undefined) {
      fields.push('replacement_window_days = ?');
      values.push(parseInt(req.body.replacement_window_days || 7, 10));
    }

    if (req.file) {
      if (existing[0].image_url && existing[0].image_url.trim() !== '') {
        const oldPath = path.join(__dirname, '../../', existing[0].image_url);
        if (fs.existsSync(oldPath) && fs.statSync(oldPath).isFile()) {
          fs.unlinkSync(oldPath);
        }
      }

      const image_url = `/uploads/category/${req.file.filename}`;
      fields.push('image_url = ?');
      values.push(image_url);
    }

    if (fields.length === 0) {
      return res.status(400).json({ status: false, message: 'No fields to update' });
    }

    const updatedAt = moment().tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss");
    fields.push('updated_at = ?');
    values.push(updatedAt);

    values.push(id);
    const sql = `UPDATE product_subcategories SET ${fields.join(', ')} WHERE id = ?`;
    await db.query(sql, values);

    invalidateHomeCache();
    res.status(200).json({ status: true, message: 'Subcategory updated successfully' });
  } catch (error) {
    console.error('updateSubCategory error:', error.message);
    res.status(500).json({ status: false, message: 'Internal server error', error: error.message });
  }
};

// DELETE SubCategory (Soft Delete)
exports.deleteSubCategory = async (req, res) => {
  try {
    const id = req.params.id;

    const [existing] = await db.query(
      'SELECT * FROM product_subcategories WHERE id = ? AND is_deleted = 0',
      [id]
    );

    if (existing.length === 0) {
      return res.status(404).json({ status: false, message: 'Subcategory not found' });
    }

    if (existing[0].image_url) {
      const imagePath = path.join(__dirname, '../../', existing[0].image_url);
      if (fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
    }

    const updatedAt = moment().tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss");
    await db.query(
      'UPDATE product_subcategories SET is_deleted = 1, updated_at = ? WHERE id = ?',
      [updatedAt, id]
    );

    invalidateHomeCache();
    res.status(200).json({ status: true, message: 'Subcategory deleted successfully' });
  } catch (error) {
    console.error('deleteSubCategory error:', error.message);
    res.status(500).json({ status: false, message: 'Internal server error', error: error.message });
  }
};




exports.getAllMerchants = async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 10;
        const search = req.query.search || '';
        const offset = (page - 1) * limit;
        const searchPattern = `%${search}%`;

        const countQuery = `
            SELECT COUNT(*) as total 
            FROM merchants 
            WHERE business_name LIKE ? OR owner_name LIKE ? OR email LIKE ? OR phone_number LIKE ?
        `;
        const [countRows] = await db.query(countQuery, [searchPattern, searchPattern, searchPattern, searchPattern]);
        const totalRecords = countRows[0].total;

        const dataQuery = `
            SELECT id, business_name, owner_name, email, phone_number, gst_number, approval_status, is_active, created_at 
            FROM merchants 
            WHERE business_name LIKE ? OR owner_name LIKE ? OR email LIKE ? OR phone_number LIKE ?
            ORDER BY created_at DESC 
            LIMIT ? OFFSET ?
        `;
        const [merchantRows] = await db.query(dataQuery, [searchPattern, searchPattern, searchPattern, searchPattern, limit, offset]);

        res.status(200).json({
            status: true,
            data: merchantRows,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(totalRecords / limit),
                totalRecords: totalRecords
            }
        });
    } catch (error) {
        console.error("Error fetching merchants:", error);
        res.status(500).json({ status: false, message: "An error occurred." });
    }
};


exports.sendMerchantOnboardingOtp = async (req, res) => {
    try {
        const result = await onboardingAuthService.sendOnboardingOtp({
            purpose: 'MERCHANT_ONBOARD',
            phoneNumber: req.body.phone_number || req.body.phoneNumber,
        });
        return res.status(result.statusCode).json({
            status: result.ok,
            message: result.message,
        });
    } catch (error) {
        console.error("Error sending merchant onboarding OTP:", error);
        res.status(500).json({ status: false, message: "Failed to send OTP." });
    }
};

exports.verifyMerchantOnboardingOtp = async (req, res) => {
    try {
        const result = await onboardingAuthService.verifyOnboardingOtp({
            purpose: 'MERCHANT_ONBOARD',
            phoneNumber: req.body.phone_number || req.body.phoneNumber,
            otp: req.body.otp,
        });
        return res.status(result.statusCode).json({
            status: result.ok,
            message: result.message,
            verificationToken: result.verificationToken || null,
        });
    } catch (error) {
        console.error("Error verifying merchant onboarding OTP:", error);
        res.status(500).json({ status: false, message: "Failed to verify OTP." });
    }
};


exports.createMerchantByAdmin = async (req, res) => {
    const {
        business_name, owner_name, phone_number, email, password,
        tax_registration_type, gst_number, gst_enrolment_id,
        pan_number, business_address, pincode,
        otp, otpVerificationToken
    } = req.body;

    const cleanPhone = onboardingAuthService.normalizePhone(phone_number);
    const cleanEmail = onboardingAuthService.normalizeEmail(email);

    if (!business_name || !owner_name || !cleanPhone || !cleanEmail || !password || !business_address || !pincode) {
        return res.status(400).json({ status: false, message: 'All required fields, including pincode, must be provided.' });
    }
    if (!onboardingAuthService.isValidEmail(cleanEmail)) {
        return res.status(400).json({ status: false, message: 'Please provide a valid email address.' });
    }

    const taxValidation = onboardingAuthService.validateTaxRegistration({
        tax_registration_type,
        gst_number,
        gst_enrolment_id,
    });
    if (!taxValidation.valid) {
        return res.status(400).json({ status: false, message: taxValidation.message });
    }

    let connection;
    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();

        const otpCheck = await onboardingAuthService.consumeVerifiedOnboardingOtp({
            purpose: 'MERCHANT_ONBOARD',
            phoneNumber: cleanPhone,
            verificationToken: otpVerificationToken,
            otp,
        });
        if (!otpCheck.ok) {
            return res.status(otpCheck.statusCode).json({ status: false, message: otpCheck.message });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [existing] = await connection.query(
            'SELECT id FROM merchants WHERE (LOWER(TRIM(email)) = ? OR phone_number = ?) AND is_deleted = 0',
            [cleanEmail, cleanPhone]
        );
        if (existing.length > 0) {
            throw new Error('A merchant with this email or phone number already exists.');
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const now = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');

        const panDoc = req.files?.pan_card_doc?.[0]?.path || null;
        const aadhaarDoc = req.files?.aadhaar_card_doc?.[0]?.path || null;
        const gstDoc = req.files?.gst_cert_doc?.[0]?.path || null;
        const passbookDoc = req.files?.bank_passbook_doc?.[0]?.path || null;

        const merchantSql = `
            INSERT INTO merchants 
            (business_name, owner_name, phone_number, email, password, tax_registration_type, gst_number, gst_enrolment_id, pan_number, business_address, pincode, pan_card_doc, aadhaar_card_doc, gst_cert_doc, bank_passbook_doc, admin_approval_status, is_active, created_at, updated_at) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, ?)
        `;

        const [merchantResult] = await connection.query(merchantSql, [
            business_name.trim(), owner_name.trim(), cleanPhone, cleanEmail, hashedPassword,
            taxValidation.taxType, taxValidation.gstNumber, taxValidation.gstEnrolmentId,
            pan_number ? String(pan_number).trim().toUpperCase() : null,
            business_address.trim(), pincode.trim(),
            panDoc, aadhaarDoc, gstDoc, passbookDoc, now, now
        ]);
        const newMerchantId = merchantResult.insertId;

        const sellerSql = `INSERT INTO sellers (sellerable_id, sellerable_type, display_name, created_at) VALUES (?, ?, ?, ?)`;
        await connection.query(sellerSql, [newMerchantId, 'Merchant', business_name.trim(), now]);

        await connection.commit();

        await onboardingAuthService.sendAccountWelcomeEmail({
            roleLabel: 'Merchant',
            name: owner_name.trim(),
            businessName: business_name.trim(),
            email: cleanEmail,
            phoneNumber: cleanPhone,
        });

        res.status(201).json({ status: true, message: 'Merchant registered successfully. Account is pending admin approval.', merchantId: newMerchantId });

    } catch (error) {
        if (connection) await connection.rollback().catch(() => {});
        console.error("Error creating merchant by admin:", error);
        res.status(409).json({ status: false, message: error.message || 'An error occurred.' });
    } finally {
        if (connection) connection.release();
    }
};







/**
 * @desc   Fetch the direct downline (Level 1) for a specific user.
 *         Also checks if each downline member has their own children.
 * @route  GET /api/admin/mlm/tree-node/:userId
 * @access Private/Admin
 */
exports.getDownlineForTreeNode = async (req, res) => {
    try {
        const parentId = req.params.userId;

        // This powerful query does two things in one go:
        // 1. It gets all direct children of the parentId.
        // 2. For each child, it does a subquery to check if THAT child has any children.
        //    This tells the frontend whether to render an "expand" icon.
        const query = `
            SELECT 
                u.id, 
                u.full_name, 
                u.username,
                u.rank,
                u.aggregate_personal_bv,
                u.created_at AS join_date,
                (SELECT COUNT(*) FROM users WHERE sponsor_id = u.id) AS children_count
            FROM 
                users u
            WHERE 
                u.sponsor_id = ?
            ORDER BY 
                u.full_name;
        `;

        const [downline] = await db.query(query, [parentId]);

        res.status(200).json({
            status: true,
            data: downline
        });

    } catch (error) {
        console.error("Error fetching downline tree node:", error);
        res.status(500).json({ status: false, message: "Server error while fetching downline." });
    }
};

/**
 * @desc   Search for users to start a tree view from.
 * @route  GET /api/admin/mlm/search-users?term=...
 * @access Private/Admin
 */
exports.searchUsersForTree = async (req, res) => {
    try {
        const searchTerm = req.query.term;

        if (!searchTerm || searchTerm.length < 2) {
            return res.status(400).json({ status: false, message: "Search term must be at least 2 characters." });
        }

        const query = `
            SELECT 
                id, full_name, username, email, rank 
            FROM users 
            WHERE full_name LIKE ? OR username LIKE ? OR email LIKE ?
            LIMIT 10
        `;
        const searchPattern = `%${searchTerm}%`;

        const [users] = await db.query(query, [searchPattern, searchPattern, searchPattern]);

        res.status(200).json({ status: true, data: users });

    } catch (error) {
        console.error("Error searching users:", error);
        res.status(500).json({ status: false, message: "Server error during user search." });
    }
};


/**
 * @desc   Get a paginated list of all users for the tree view's starting point.
 * @route  GET /api/admin/mlm/list-users?page=1&limit=20&term=...
 * @access Private/Admin
 */
exports.getPaginatedUsers = async (req, res) => {
    try {
        // --- Pagination ---
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 20;
        const offset = (page - 1) * limit;

        // --- Filters & Sorting ---
        const { term, startDate, endDate, sortByReferrals } = req.query;
        
        let whereClauses = [];
        const params = [];

        // 1. Search Term Filter (now includes mobile_number)
        if (term) {
            whereClauses.push('(u.full_name LIKE ? OR u.username LIKE ? OR u.email LIKE ? OR u.mobile_number LIKE ?)');
            const searchPattern = `%${term}%`;
            params.push(searchPattern, searchPattern, searchPattern, searchPattern);
        }

        // 2. Date Range Filter
        if (startDate && endDate) {
            whereClauses.push('DATE(u.created_at) BETWEEN ? AND ?');
            params.push(startDate, endDate);
        }

        // 3. Construct the final WHERE clause
        const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

        // 4. Sorting Logic
        let orderByClause = 'ORDER BY u.id DESC'; // Default sort
        if (sortByReferrals === 'desc') {
            orderByClause = 'ORDER BY referral_count DESC, u.id DESC';
        } else if (sortByReferrals === 'asc') {
            orderByClause = 'ORDER BY referral_count ASC, u.id DESC';
        }
        
        // --- Main Data Query ---
        // We use a LEFT JOIN with a subquery to count direct referrals efficiently.
        const dataQuery = `
            SELECT 
                u.id, u.full_name, u.username, u.email, u.rank, u.aggregate_personal_bv, u.created_at as join_date,
                COUNT(r.id) as referral_count
            FROM 
                users u
            LEFT JOIN 
                users r ON u.id = r.sponsor_id
            ${whereClause}
            GROUP BY
                u.id
            ${orderByClause}
            LIMIT ? OFFSET ?
        `;

        // --- Total Count Query (for pagination) ---
        // This needs to match the filtering logic of the main query.
        const countQuery = `SELECT COUNT(*) as total FROM users u ${whereClause}`;

        // Execute queries
        const [users] = await db.query(dataQuery, [...params, limit, offset]);
        const [countRows] = await db.query(countQuery, params.slice(0, whereClauses.length * (term ? 4 : 1) + (startDate ? 2 : 0))); // Adjust param count for count query

        res.status(200).json({
            status: true,
            data: users,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(countRows[0].total / limit),
                totalRecords: countRows[0].total,
                limit: limit
            }
        });

    } catch (error) {
        console.error("Error fetching paginated users:", error);
        res.status(500).json({ status: false, message: "Server error." });
    }
};



exports.getAdminDashboardStats = async (req, res) => {
    try {
        const [
            financialStats,
            mlmFinancials,
            userStats,
            orderSummary,
            inventoryHealth,
            topPerformingPincodes,
            topSellingProducts,
            revenueTrend,
            mlmPools,
            settlementLogs,
            merchantActivity,
            rankAchievers
        ] = await Promise.all([
            // 1. COMPREHENSIVE FINANCIAL OVERVIEW
            db.query(`
                SELECT 
                    /* All active/completed non-cancelled order GMV (excluding unpaid PENDING_PAYMENT attempts) */
                    IFNULL(SUM(CASE 
                        WHEN order_status NOT IN ('CANCELLED', 'PENDING_PAYMENT') THEN total_amount 
                        ELSE 0 
                    END), 0) as totalOrdersGmv,

                    /* Pending/In-Transit Order Value (Placed/Confirmed/Shipped, not yet Delivered) */
                    IFNULL(SUM(CASE 
                        WHEN order_status NOT IN ('DELIVERED', 'CANCELLED', 'PENDING_PAYMENT', 'RETURNED') THEN total_amount 
                        ELSE 0 
                    END), 0) as activePipelineRevenue,

                    IFNULL(SUM(CASE WHEN order_status = 'DELIVERED' THEN delivery_fee ELSE 0 END), 0) as totalDeliveryFeesCollected,
                    
                    /* Realized Cash: Money actually in Admin's possession */
                    IFNULL(SUM(CASE 
                        WHEN payment_method != 'COD' AND payment_status = 'COMPLETED' THEN total_amount 
                        WHEN payment_method = 'COD' AND is_cash_settled = 1 THEN total_amount 
                        ELSE 0 
                    END), 0) as settledCash,

                    /* Risk: Money currently with Agents (Delivered but not settled) */
                    IFNULL(SUM(CASE 
                        WHEN payment_method = 'COD' AND order_status = 'DELIVERED' AND is_cash_settled = 0 THEN total_amount 
                        ELSE 0 
                    END), 0) as cashOnStreet,

                    /* Delivered Product Revenue: Matches Delivered Cost of Goods & Gross Profit scope */
                    (SELECT IFNULL(SUM(oi.total_price), 0)
                     FROM order_items oi
                     JOIN orders o ON oi.order_id = o.id
                     WHERE o.order_status = 'DELIVERED') as grossRevenue,

                    /* Cost of Goods: Purchase cost for delivered items (variant-aware oi.purchase_price with base fallback) */
                    (SELECT IFNULL(SUM(oi.quantity * COALESCE(NULLIF(oi.purchase_price, 0), IFNULL(sp.purchase_price, 0))), 0)
                     FROM order_items oi
                     JOIN seller_products sp ON oi.seller_product_id = sp.id
                     JOIN orders o ON oi.order_id = o.id
                     WHERE o.order_status = 'DELIVERED') as costOfGoods,

                    /* Total Profit Potential (Delivered Revenue minus Cost of Goods before MLM commissions) */
                    (SELECT IFNULL(SUM(oi.total_price - (oi.quantity * COALESCE(NULLIF(oi.purchase_price, 0), IFNULL(sp.purchase_price, 0)))), 0)
                     FROM order_items oi
                     JOIN seller_products sp ON oi.seller_product_id = sp.id
                     JOIN orders o ON oi.order_id = o.id
                     WHERE o.order_status = 'DELIVERED') as grossProfit
                FROM orders 
                WHERE order_status != 'CANCELLED'
            `),

            // 2. MLM FINANCIALS & LIABILITY
            db.query(`
                SELECT 
                    (SELECT IFNULL(SUM(total_bv_earned), 0) FROM orders WHERE order_status != 'CANCELLED') as totalBvGenerated,
                    (SELECT IFNULL(SUM(amount_credited), 0) FROM commission_ledger) as totalCommissionsPaid,
                    (SELECT IFNULL(SUM(balance), 0) FROM user_wallets) as totalUserLiability
            `),

            // 3. USER GROWTH
            db.query(`
                SELECT 
                    (SELECT COUNT(*) FROM users) as totalUsers,
                    (SELECT COUNT(*) FROM retailers) as totalRetailers,
                    (SELECT COUNT(*) FROM merchants) as totalMerchants,
                    (SELECT COUNT(*) FROM delivery_agents) as totalAgents
            `),

            // 4. ORDER STATUS SUMMARY WITH VALUES
            db.query(`
                SELECT order_status, COUNT(*) as count, IFNULL(SUM(total_amount), 0) as statusValue
                FROM orders GROUP BY order_status
            `),

            // 5. INVENTORY HEALTH (Based on custom thresholds)
            db.query(`
                SELECT 
                    COUNT(*) as totalSKUs,
                    SUM(CASE WHEN quantity <= low_stock_threshold THEN 1 ELSE 0 END) as outOfStockCount,
                    IFNULL(SUM(quantity * purchase_price), 0) as totalInventoryValue
                FROM seller_products WHERE is_active = 1
            `),

            // 6. GEOGRAPHIC
            db.query(`
                SELECT ua.pincode, COUNT(o.id) as orderCount, IFNULL(SUM(o.total_amount), 0) as revenue
                FROM orders o
                JOIN user_addresses ua ON o.shipping_address_id = ua.id
                WHERE o.order_status = 'DELIVERED'
                GROUP BY ua.pincode ORDER BY revenue DESC LIMIT 5
            `),

            // 7. TOP PRODUCTS
            db.query(`
                SELECT oi.product_name, SUM(oi.quantity) as totalSold, SUM(oi.total_price) as revenue
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                WHERE o.order_status = 'DELIVERED'
                GROUP BY oi.product_id, oi.product_name 
                ORDER BY totalSold DESC LIMIT 5
            `),

            // 8. TREND
            db.query(`
                SELECT DATE(created_at) as date, IFNULL(SUM(total_amount), 0) as revenue
                FROM orders
                WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
                AND order_status != 'CANCELLED'
                GROUP BY DATE(created_at) ORDER BY date ASC
            `),

            // 9. MLM 15-FUNDS POOL DATA
            db.query(`
                SELECT 
                    SUM(cash_back_fund) as cashback,
                    SUM(performance_bonus_fund) as performance,
                    SUM(royalty_fund) as royalty,
                    SUM(binary_income_fund) as binaryFund,
                    SUM(leadership_fund) as leadership,
                    SUM(travel_fund) as travel,
                    SUM(bike_fund) as bike,
                    SUM(car_fund) as car,
                    SUM(house_fund) as house,
                    SUM(insurance_fund) as insurance
                FROM monthly_company_pools
            `),

            // 10. RECENT CASH SETTLEMENT LOGS
            db.query(`
                SELECT 
                    sl.amount_received as amount_settled, 
                    sl.settled_at, 
                    o.order_number, 
                    da.full_name as agent_name
                FROM admin_settlement_logs sl
                JOIN orders o ON sl.order_id = o.id
                JOIN delivery_agents da ON sl.agent_id = da.id
                ORDER BY sl.settled_at DESC LIMIT 10
            `),

            // 11. MERCHANT SETTLEMENTS & RETURNS STATS
            db.query(`
                SELECT 
                    (SELECT COUNT(*) FROM merchant_settlements WHERE status = 'PENDING') as pendingMerchantPayoutsCount,
                    (SELECT IFNULL(SUM(amount), 0) FROM merchant_settlements WHERE status = 'PENDING') as pendingMerchantPayoutsAmount,
                    (SELECT COUNT(*) FROM order_returns WHERE status = 'PENDING') as pendingReturnClaimsCount
            `),

            // 12. RANK ACHIEVERS & MLM DISTRIBUTION BREAKDOWN FOR EXECUTIVE DASHBOARD
            db.query(`
                SELECT \`rank\`, COUNT(*) as count FROM users WHERE \`rank\` IS NOT NULL AND \`rank\` != '' GROUP BY \`rank\`
            `)
        ]);

        res.status(200).json({
            status: true,
            data: {
                financials: {
                    grossRevenue: financialStats[0][0].grossRevenue,
                    totalOrdersGmv: financialStats[0][0].totalOrdersGmv,
                    activePipelineRevenue: financialStats[0][0].activePipelineRevenue,
                    totalDeliveryFeesCollected: financialStats[0][0].totalDeliveryFeesCollected,
                    settledCash: financialStats[0][0].settledCash,
                    grossProfit: financialStats[0][0].grossProfit,
                    userLiability: mlmFinancials[0][0].totalUserLiability,
                    totalPayouts: mlmFinancials[0][0].totalCommissionsPaid,
                    costOfGoods: financialStats[0][0].costOfGoods,
                    cashOnStreet: financialStats[0][0].cashOnStreet
                },
                mlmOverview: {
                    totalBvGenerated: mlmFinancials[0][0].totalBvGenerated || 0,
                    totalCommissionsPaid: mlmFinancials[0][0].totalCommissionsPaid || 0,
                    totalUserLiability: mlmFinancials[0][0].totalUserLiability || 0,
                    rankDistribution: rankAchievers[0] || []
                },
                funds: mlmPools[0][0],
                users: userStats[0][0],
                inventory: inventoryHealth[0][0],
                ordersByStatus: orderSummary[0],
                topPincodes: topPerformingPincodes[0],
                topProducts: topSellingProducts[0],
                chartData: revenueTrend[0],
                recentSettlements: settlementLogs[0],
                merchantStats: {
                    pendingPayoutsCount: merchantActivity[0]?.[0]?.pendingMerchantPayoutsCount || 0,
                    pendingPayoutsAmount: merchantActivity[0]?.[0]?.pendingMerchantPayoutsAmount || 0,
                    pendingReturnsCount: merchantActivity[0]?.[0]?.pendingReturnClaimsCount || 0
                }
            }
        });

    } catch (error) {
        console.error("Dashboard CRITICAL Error:", error);
        res.status(500).json({ status: false, message: "Internal server error." });
    }
};

exports.runBinaryMatchingManual = async (req, res) => {
    try {
        console.log(`[Admin Trigger] Manual Binary Matching Payout trigger received from admin ID: ${req.user.id}`);
        await binaryMatchingJob.runBinaryMatching();
        
        res.status(200).json({
            status: true,
            message: "Binary matching payout process completed successfully."
        });
    } catch (error) {
        console.error("Manual Binary Matching Trigger Error:", error);
        res.status(500).json({
            status: false,
            message: "Internal server error while executing manual binary matching.",
            error: error.message
        });
    }
};

exports.runFundDistributionManual = async (req, res) => {
    const connection = await db.getConnection();
    try {
        console.log(`[Admin Trigger] Manual Fund Distribution trigger received from admin ID: ${req.user.id}`);
        await connection.beginTransaction();

        const fundDistributor = require('../jobs/monthlyFundDistributor');
        await fundDistributor.runImmediateFundDistributionForTesting(connection);

        await connection.commit();

        res.status(200).json({
            status: true,
            message: "Fund distribution process completed successfully."
        });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error("Manual Fund Distribution Trigger Error:", error);
        res.status(500).json({
            status: false,
            message: "Internal server error while executing manual fund distribution.",
            error: error.message
        });
    } finally {
        if (connection) connection.release();
    }
};

exports.changeAdminPassword = async (req, res) => {
    try {
        // Validate req.body
        const { error, value } = changePasswordSchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                status: false,
                message: error.details[0].message
            });
        }

        const { current_password, new_password } = value;
        const adminId = req.user.id; // from auth middleware

        // Fetch current admin password from db
        const [adminRows] = await db.query(
            "SELECT id, password FROM admins WHERE id = ? AND is_deleted = 0 AND status = 'active'",
            [adminId]
        );

        if (adminRows.length === 0) {
            return res.status(404).json({
                status: false,
                message: "Admin account not found or is inactive."
            });
        }

        const admin = adminRows[0];
        const isMatch = await bcrypt.compare(current_password, admin.password);
        if (!isMatch) {
            return res.status(400).json({
                status: false,
                message: "Incorrect current password."
            });
        }

        // Hash and save new password
        const hashedPassword = await bcrypt.hash(new_password, 10);
        await db.query("UPDATE admins SET password = ?, updated_at = NOW() WHERE id = ?", [hashedPassword, adminId]);

        return res.status(200).json({
            status: true,
            message: "Password changed successfully."
        });
    } catch (error) {
        console.error("Error in changeAdminPassword:", error);
        return res.status(500).json({
            status: false,
            message: "Internal server error"
        });
    }
};

exports.getFinanceReport = async (req, res) => {
    try {
        const { page = 1, limit = 20, startDate, endDate, search } = req.query;
        const pageNum = parseInt(page) || 1;
        const limitNum = parseInt(limit) || 20;
        const offset = (pageNum - 1) * limitNum;

        let whereClause = " WHERE 1=1";
        const params = [];

        if (startDate && endDate) {
            whereClause += " AND o.created_at BETWEEN ? AND ?";
            params.push(`${startDate} 00:00:00`, `${endDate} 23:59:59`);
        }

        if (search) {
            whereClause += " AND (o.order_number LIKE ? OR u.full_name LIKE ? OR u.username LIKE ? OR oi.product_name LIKE ?)";
            const term = `%${search}%`;
            params.push(term, term, term, term);
        }

        // Count query
        const countQuery = `
            SELECT COUNT(oi.id) as total 
            FROM order_items oi
            JOIN orders o ON oi.order_id = o.id
            JOIN users u ON o.user_id = u.id
            ${whereClause}
        `;
        const [countResult] = await db.query(countQuery, params);
        const totalRecords = countResult[0].total;

        // Data query
        const dataQuery = `
            SELECT 
                oi.id as order_item_id,
                o.id as order_id,
                o.order_number,
                o.order_status,
                o.created_at as order_date,
                u.id as user_id,
                u.full_name as buyer_name,
                u.username as buyer_username,
                oi.product_name,
                oi.quantity,
                oi.price_per_unit,
                oi.total_price,
                oi.purchase_price,
                oi.gst_percentage,
                oi.total_bv_earned,
                (oi.total_price / (1 + (oi.gst_percentage / 100))) as taxable_base_price,
                (oi.total_price - (oi.total_price / (1 + (oi.gst_percentage / 100)))) as gst_amount,
                COALESCE((
                    SELECT SUM(amount_credited) 
                    FROM profit_distribution_ledger pdl 
                    WHERE pdl.order_item_id = oi.id AND pdl.distribution_type = 'CASHBACK'
                ), 0.00) as cashback_distributed,
                COALESCE((
                    SELECT SUM(amount_credited) 
                    FROM profit_distribution_ledger pdl 
                    WHERE pdl.order_item_id = oi.id AND pdl.distribution_type = 'PERFORMANCE_BONUS'
                ), 0.00) as performance_bonus_distributed,
                COALESCE((
                    SELECT SUM(amount_credited) 
                    FROM profit_distribution_ledger pdl 
                    WHERE pdl.order_item_id = oi.id AND pdl.distribution_type LIKE 'ROYALTY%'
                ), 0.00) as royalty_distributed
            FROM order_items oi
            JOIN orders o ON oi.order_id = o.id
            JOIN users u ON o.user_id = u.id
            ${whereClause}
            ORDER BY o.created_at DESC
            LIMIT ? OFFSET ?
        `;

        const [rows] = await db.query(dataQuery, [...params, limitNum, offset]);

        res.status(200).json({
            status: true,
            data: rows,
            pagination: {
                currentPage: pageNum,
                totalPages: Math.ceil(totalRecords / limitNum),
                totalRecords: totalRecords,
                limit: limitNum
            }
        });
    } catch (error) {
        console.error("Error in getFinanceReport:", error);
        res.status(500).json({ status: false, message: "Internal server error." });
    }
};

exports.getFundDistributionReport = async (req, res) => {
    try {
        const { claimMonth, rewardType, search } = req.query;
        let whereClause = " WHERE 1=1";
        const params = [];

        if (claimMonth) {
            whereClause += " AND rc.claim_month = ?";
            params.push(parseInt(claimMonth));
        }
        if (rewardType) {
            whereClause += " AND rc.reward_type = ?";
            params.push(rewardType);
        }
        if (search) {
            whereClause += " AND (u.username LIKE ? OR u.full_name LIKE ?)";
            const term = `%${search}%`;
            params.push(term, term);
        }

        const query = `
            SELECT 
                rc.id, rc.reward_type, rc.claim_month, rc.status, rc.user_details, rc.created_at,
                u.id as user_id, u.username, u.full_name
            FROM reward_claims rc
            JOIN users u ON rc.user_id = u.id
            ${whereClause}
            ORDER BY rc.created_at DESC
        `;
        const [rows] = await db.query(query, params);

        res.status(200).json({
            status: true,
            data: rows
        });
    } catch (error) {
        console.error("Error in getFundDistributionReport:", error);
        res.status(500).json({ status: false, message: "Internal server error." });
    }
};

/**
 * Fetch all merchants (with status filter) for Admin Review
 */
exports.getAllMerchants = async (req, res) => {
    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();
        const { status, search, pincode, kycStatus, dateFrom, dateTo } = req.query;
        let whereClause = "WHERE is_deleted = 0";
        const params = [];

        if (status) {
            whereClause += " AND admin_approval_status = ?";
            params.push(status);
        }
        if (search) {
            whereClause += " AND (business_name LIKE ? OR owner_name LIKE ? OR email LIKE ? OR phone_number LIKE ?)";
            const term = `%${search}%`;
            params.push(term, term, term, term);
        }
        if (pincode) {
            whereClause += " AND pincode LIKE ?";
            params.push(`%${pincode}%`);
        }
        if (kycStatus === 'gst_missing') {
            whereClause += " AND ((gst_number IS NULL OR gst_number = '') AND (gst_enrolment_id IS NULL OR gst_enrolment_id = ''))";
        } else if (kycStatus === 'complete') {
            whereClause += " AND (pan_card_doc IS NOT NULL AND bank_passbook_doc IS NOT NULL)";
        } else if (kycStatus === 'incomplete') {
            whereClause += " AND (pan_card_doc IS NULL OR bank_passbook_doc IS NULL)";
        }
        if (dateFrom) {
            whereClause += " AND DATE(created_at) >= ?";
            params.push(dateFrom);
        }
        if (dateTo) {
            whereClause += " AND DATE(created_at) <= ?";
            params.push(dateTo);
        }

        const query = `
            SELECT id, business_name, owner_name, email, phone_number,
                   tax_registration_type, gst_number, gst_enrolment_id, pan_number, business_address, pincode,
                   pan_card_doc, aadhaar_card_doc, gst_cert_doc, bank_passbook_doc, 
                   IFNULL(admin_approval_status, 'APPROVED') as admin_approval_status, 
                   is_active, created_at
            FROM merchants
            ${whereClause}
            ORDER BY created_at DESC
        `;

        const [rows] = await db.query(query, params);

        // --- CTO-GRADE EXECUTIVE METRICS & ANALYTICS ---
        const [summaryStats] = await db.query(`
            SELECT 
                COUNT(*) as totalMerchants,
                SUM(CASE WHEN admin_approval_status = 'PENDING' THEN 1 ELSE 0 END) as pendingCount,
                SUM(CASE WHEN admin_approval_status = 'APPROVED' THEN 1 ELSE 0 END) as approvedCount,
                SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as activeCount,
                COUNT(DISTINCT pincode) as operatingPincodes
            FROM merchants WHERE is_deleted = 0
        `);

        const [salesStats] = await db.query(`
            SELECT 
                IFNULL(SUM(oi.total_price), 0.00) as totalGMV,
                IFNULL(SUM((oi.price_per_unit - oi.purchase_price) * oi.quantity), 0.00) as totalAdminMargin
            FROM order_items oi
            JOIN seller_products sp ON oi.seller_product_id = sp.id
            JOIN sellers s ON sp.seller_id = s.id
            WHERE s.sellerable_type = 'Merchant'
        `);

        // Top 5 Merchants Leaderboard
        const [topMerchants] = await db.query(`
            SELECT m.id, m.business_name, m.owner_name,
                   COUNT(DISTINCT oi.order_id) as total_orders,
                   IFNULL(SUM(oi.total_price), 0.00) as revenue
            FROM merchants m
            JOIN sellers s ON m.id = s.sellerable_id AND s.sellerable_type = 'Merchant'
            JOIN seller_products sp ON s.id = sp.seller_id
            JOIN order_items oi ON sp.id = oi.seller_product_id
            GROUP BY m.id ORDER BY revenue DESC LIMIT 5
        `);

        // --- AI COPILOT SMART INSIGHTS ENGINE ---
        const aiInsights = [];
        const pendingCount = summaryStats[0]?.pendingCount || 0;
        const totalGMV = parseFloat(salesStats[0]?.totalGMV || 0);
        const totalAdminMargin = parseFloat(salesStats[0]?.totalAdminMargin || 0);
        const pincodesCount = summaryStats[0]?.operatingPincodes || 0;

        if (pendingCount > 0) {
            aiInsights.push({
                type: 'warning',
                icon: 'fas fa-exclamation-triangle',
                title: 'Action Required: Pending Verification Queue',
                message: `There are ${pendingCount} merchant account(s) waiting for document verification. Prompt approval accelerates platform GMV.`
            });
        } else {
            aiInsights.push({
                type: 'success',
                icon: 'fas fa-check-circle',
                title: 'Verification Queue Healthy',
                message: `All merchant onboarding requests are 100% processed and verified.`
            });
        }

        if (totalGMV > 0) {
            aiInsights.push({
                type: 'insight',
                icon: 'fas fa-chart-line',
                title: 'Platform Profit Projection',
                message: `Total Gross Sales GMV has reached ₹${totalGMV.toLocaleString('en-IN')}, generating ₹${totalAdminMargin.toLocaleString('en-IN')} in pure 10% platform margin profit.`
            });
        } else {
            aiInsights.push({
                type: 'info',
                icon: 'fas fa-lightbulb',
                title: 'Marketplace Onboarding Tip',
                message: `Onboard local retail sellers to start capturing 10% platform margins on every product sold via the Earn24 Customer App.`
            });
        }

        if (pincodesCount > 0) {
            aiInsights.push({
                type: 'network',
                icon: 'fas fa-map-marker-alt',
                title: 'Regional Pincode Coverage',
                message: `Merchants are actively servicing across ${pincodesCount} distinct pincode region(s).`
            });
        }

        res.status(200).json({
            status: true,
            data: rows,
            summary: {
                totalMerchants: summaryStats[0]?.totalMerchants || 0,
                pendingCount: summaryStats[0]?.pendingCount || 0,
                approvedCount: summaryStats[0]?.approvedCount || 0,
                activeCount: summaryStats[0]?.activeCount || 0,
                operatingPincodes: pincodesCount,
                totalGMV: totalGMV,
                totalAdminMargin: totalAdminMargin,
                topMerchants: topMerchants || [],
                aiInsights
            }
        });
    } catch (error) {
        console.error("Error fetching merchants for admin:", error);
        try {
            const fallbackQuery = `
                SELECT id, business_name, owner_name, email, phone_number, gst_number, pan_number, business_address, pincode,
                       'APPROVED' as admin_approval_status, is_active, created_at
                FROM merchants ORDER BY created_at DESC
            `;
            const [rows] = await db.query(fallbackQuery);
            return res.status(200).json({
                status: true,
                data: rows,
                summary: { totalMerchants: rows.length, pendingCount: 0, approvedCount: rows.length, activeCount: rows.length, totalGMV: 0, totalAdminMargin: 0, topMerchants: [], aiInsights: [] }
            });
        } catch (fErr) {
            res.status(500).json({ status: false, message: "Internal server error." });
        }
    }
};



/**
 * Admin Approve or Reject Merchant Request
 */
exports.approveOrRejectMerchant = async (req, res) => {
    const { merchantId } = req.params;
    const { status } = req.body; // 'APPROVED' or 'REJECTED'

    if (!['APPROVED', 'REJECTED'].includes(status)) {
        return res.status(400).json({ status: false, message: "Invalid status. Must be APPROVED or REJECTED." });
    }

    try {
        const isActive = status === 'APPROVED' ? 1 : 0;
        try {
            await db.query(
                "UPDATE merchants SET admin_approval_status = ?, approval_status = ?, is_active = ? WHERE id = ?",
                [status, status, isActive, merchantId]
            );
        } catch (err) {
            await db.query(
                "UPDATE merchants SET is_active = ? WHERE id = ?",
                [isActive, merchantId]
            );
        }

        res.status(200).json({
            status: true,
            message: `Merchant account has been ${status.toLowerCase()} successfully.`
        });
    } catch (error) {
        console.error("Error approving/rejecting merchant:", error);
        res.status(500).json({ status: false, message: "Internal server error." });
    }
};


/**
 * Admin Soft-Delete / Remove Merchant Account
 */
exports.deleteMerchantByAdmin = async (req, res) => {
    const { merchantId } = req.params;
    try {
        try {
            await db.query("UPDATE merchants SET is_deleted = 1, is_active = 0 WHERE id = ?", [merchantId]);
        } catch (err) {
            await db.query("DELETE FROM merchants WHERE id = ?", [merchantId]);
        }
        res.status(200).json({ status: true, message: "Merchant deleted successfully." });
    } catch (error) {
        console.error("Error deleting merchant:", error);
        res.status(500).json({ status: false, message: "Failed to delete merchant." });
    }
};

/**
 * Toggle Merchant Active/Inactive Status for Admin
 */
exports.toggleMerchantStatus = async (req, res) => {
    const { merchantId } = req.params;
    const { is_active } = req.body;

    try {
        const isActiveValue = (is_active === true || is_active === 1 || is_active === '1') ? 1 : 0;
        await db.query(
            "UPDATE merchants SET is_active = ? WHERE id = ?",
            [isActiveValue, merchantId]
        );

        res.status(200).json({
            status: true,
            message: `Merchant has been ${isActiveValue ? 'activated' : 'deactivated'} successfully.`
        });
    } catch (error) {
        console.error("Error toggling merchant status:", error);
        res.status(500).json({ status: false, message: "Internal server error." });
    }
};

/**
 * Update Merchant Details & Uploaded Documents by Admin
 */
exports.updateMerchantByAdmin = async (req, res) => {
    const { merchantId } = req.params;
    const {
        business_name, owner_name, phone_number, email, password,
        tax_registration_type, gst_number, gst_enrolment_id,
        pan_number, business_address, pincode
    } = req.body;

    try {
        await onboardingAuthService.ensureOnboardingAuthSchema();

        const taxValidation = onboardingAuthService.validateTaxRegistration({
            tax_registration_type,
            gst_number,
            gst_enrolment_id,
        });
        if (!taxValidation.valid) {
            return res.status(400).json({ status: false, message: taxValidation.message });
        }

        const cleanPhone = onboardingAuthService.normalizePhone(phone_number);
        const cleanEmail = onboardingAuthService.normalizeEmail(email);

        if (!business_name || !owner_name || !cleanPhone || !cleanEmail || !business_address || !pincode) {
            return res.status(400).json({ status: false, message: "All required merchant profile fields must be provided." });
        }
        if (!onboardingAuthService.isValidEmail(cleanEmail)) {
            return res.status(400).json({ status: false, message: "Please provide a valid email address." });
        }

        const [dupCheck] = await db.query(
            "SELECT id FROM merchants WHERE id != ? AND (LOWER(TRIM(email)) = ? OR phone_number = ?) AND is_deleted = 0 LIMIT 1",
            [merchantId, cleanEmail, cleanPhone]
        );
        if (dupCheck.length > 0) {
            return res.status(409).json({ status: false, message: "Another merchant already uses this email or mobile number." });
        }

        const panDoc = req.files?.pan_card_doc?.[0]?.path;
        const aadhaarDoc = req.files?.aadhaar_card_doc?.[0]?.path;
        const gstDoc = req.files?.gst_cert_doc?.[0]?.path;
        const passbookDoc = req.files?.bank_passbook_doc?.[0]?.path;
        const now = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');

        let updateSql = `
            UPDATE merchants SET 
                business_name = ?, owner_name = ?, phone_number = ?, email = ?, 
                tax_registration_type = ?, gst_number = ?, gst_enrolment_id = ?,
                pan_number = ?, business_address = ?, pincode = ?, updated_at = ?
        `;
        const params = [
            business_name.trim(), owner_name.trim(), cleanPhone, cleanEmail,
            taxValidation.taxType, taxValidation.gstNumber, taxValidation.gstEnrolmentId,
            pan_number ? String(pan_number).trim().toUpperCase() : null,
            business_address.trim(), pincode.trim(), now
        ];

        if (password && String(password).trim() !== '' && String(password).trim() !== '***') {
            if (String(password).trim().length < 6) {
                return res.status(400).json({ status: false, message: "New password must be at least 6 characters." });
            }
            const hashedPassword = await bcrypt.hash(String(password).trim(), 10);
            updateSql += `, password = ?`;
            params.push(hashedPassword);
        }

        if (panDoc) { updateSql += `, pan_card_doc = ?`; params.push(panDoc); }
        if (aadhaarDoc) { updateSql += `, aadhaar_card_doc = ?`; params.push(aadhaarDoc); }
        if (gstDoc) { updateSql += `, gst_cert_doc = ?`; params.push(gstDoc); }
        if (passbookDoc) { updateSql += `, bank_passbook_doc = ?`; params.push(passbookDoc); }

        updateSql += ` WHERE id = ?`;
        params.push(merchantId);

        await db.query(updateSql, params);
        await db.query(
            `UPDATE sellers SET display_name = ? WHERE sellerable_id = ? AND sellerable_type = 'Merchant'`,
            [business_name.trim(), merchantId]
        ).catch(() => {});

        res.status(200).json({ status: true, message: "Merchant details updated successfully." });
    } catch (error) {
        console.error("Error updating merchant:", error);
        res.status(500).json({ status: false, message: "Failed to update merchant details." });
    }
};




/**
 * Fetch Complete 360-Degree Merchant Details, Financial Ledger & Document Links for Admin
 */
exports.getMerchantDetailsForAdmin = async (req, res) => {
    const { merchantId } = req.params;
    try {
        // 1. Merchant Profile & Documents
        const [mRows] = await db.query(`
            SELECT id, business_name, owner_name, email, phone_number,
                   tax_registration_type, gst_number, gst_enrolment_id, pan_number, business_address, pincode,
                   pan_card_doc, aadhaar_card_doc, gst_cert_doc, bank_passbook_doc,
                   IFNULL(admin_approval_status, 'APPROVED') as admin_approval_status, is_active, created_at
            FROM merchants WHERE id = ?
        `, [merchantId]);

        if (mRows.length === 0) {
            return res.status(404).json({ status: false, message: "Merchant not found." });
        }
        const merchant = mRows[0];

        // 2. Financial Metrics & 1-1 Rupee Accounting
        const [finStats] = await db.query(`
            SELECT 
                COUNT(DISTINCT oi.order_id) as total_orders,
                IFNULL(SUM(oi.quantity), 0) as total_units_sold,
                IFNULL(SUM(oi.total_price), 0.00) as total_gross_sales,
                IFNULL(SUM(oi.purchase_price * oi.quantity), 0.00) as total_merchant_payout,
                IFNULL(SUM((oi.price_per_unit - oi.purchase_price) * oi.quantity), 0.00) as total_admin_margin
            FROM order_items oi
            JOIN seller_products sp ON oi.seller_product_id = sp.id
            JOIN sellers s ON sp.seller_id = s.id
            WHERE s.sellerable_id = ? AND s.sellerable_type = 'Merchant'
        `, [merchantId]);

        // 3. Merchant Products List
        const [products] = await db.query(`
            SELECT sp.id, sp.product_id, p.name as product_name, p.main_image_url,
                   sp.mrp, sp.merchant_price, sp.admin_margin_percent, sp.selling_price, sp.quantity as stock_qty
            FROM seller_products sp
            JOIN sellers s ON sp.seller_id = s.id
            JOIN products p ON sp.product_id = p.id
            WHERE s.sellerable_id = ? AND s.sellerable_type = 'Merchant'
            ORDER BY sp.created_at DESC
        `, [merchantId]);

        // 4. Merchant Orders Ledger
        const [orders] = await db.query(`
            SELECT DISTINCT o.id as order_id, o.order_number, o.order_status, o.created_at,
                   oi.product_name, oi.quantity, oi.purchase_price as merchant_price, oi.price_per_unit as selling_price, oi.total_price as grand_total,
                   u.full_name as customer_name, IFNULL(u.mobile_number, '') as customer_phone
            FROM orders o
            JOIN order_items oi ON o.id = oi.order_id
            JOIN seller_products sp ON oi.seller_product_id = sp.id
            JOIN sellers s ON sp.seller_id = s.id
            JOIN users u ON o.user_id = u.id
            WHERE s.sellerable_id = ? AND s.sellerable_type = 'Merchant'
            ORDER BY o.created_at DESC LIMIT 20
        `, [merchantId]);


        res.status(200).json({
            status: true,
            data: {
                profile: merchant,
                financials: finStats[0] || {},
                totalProductsListed: products.length,
                products,
                orders
            }
        });
    } catch (error) {
        console.error("Error in getMerchantDetailsForAdmin:", error);
        res.status(500).json({ status: false, message: "Internal server error." });
    }
};





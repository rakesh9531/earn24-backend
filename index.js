
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const db = require('./db'); // Ensure this path is correct
const apiRouter = require('./route');
const moment = require('moment-timezone');
const path = require('path');

const { scheduleQualificationJob } = require('./src/jobs/monthlyQualificationJob');
const { scheduleFundJob } = require('./src/jobs/monthlyFundDistributor');
const { scheduleBinaryMatchingJob } = require('./src/jobs/binaryMatchingJob');


const app = express();
const http = require('http');
const { Server } = require('socket.io');

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.set('socketio', io);

io.on('connection', (socket) => {
  console.log('Client connected to socket:', socket.id);

  socket.on('join', (room) => {
    socket.join(room);
    console.log(`Socket ${socket.id} joined room: ${room}`);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected from socket:', socket.id);
  });
});




// Middleware
// app.use(cors());



// const corsOptions = {
//   origin: [
//     'https://newadmin.earn24.in', 
//     'http://localhost:4200'
//   ],
//   methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], // ✅ Explicitly allow all
//   allowedHeaders: ['Content-Type', 'Authorization'],
//   credentials: true
// };

// app.use(cors(corsOptions));



// const corsOptions = {
//   origin: function (origin, callback) {
//     const whitelist = [
//       'https://newadmin.earn24.in', 
//       'http://localhost:4200',
//       'http://127.0.0.1:4200' // Add this
//     ];
//     // Allow requests with no origin (like mobile apps or curl) 
//     // or if the origin is in the whitelist
//     if (!origin || whitelist.indexOf(origin) !== -1) {
//       callback(null, true);
//     } else {
//       callback(new Error('Not allowed by CORS'));
//     }
//   },
//   methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
//   allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'], // Added more common headers
//   credentials: true,
//   optionsSuccessStatus: 200 // Some legacy browsers choke on 204
// };


const corsOptions = {
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);

    if (
      origin.endsWith('.earn24.in') ||
      origin.includes('earn24.in') ||
      origin.includes('payu.in') ||
      origin.includes('localhost') ||
      origin.includes('127.0.0.1')
    ) {
      callback(null, true);
    } else {
      callback(null, true);
    }
  },
  credentials: true
};



app.use(cors(corsOptions));

// Auto-verify and create seller_product_variants table if missing on live server
async function ensureTablesExist() {
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS seller_product_variants (
                id INT AUTO_INCREMENT PRIMARY KEY,
                seller_product_id INT NOT NULL,
                product_id INT NULL,
                title VARCHAR(255) NULL,
                color VARCHAR(100) NULL,
                size VARCHAR(100) NULL,
                sku VARCHAR(100) NULL,
                price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                mrp DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                stock_quantity INT NOT NULL DEFAULT 0,
                variant_image_url LONGTEXT NULL,
                variant_image_urls LONGTEXT NULL,
                is_active TINYINT(1) DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_sp_id (seller_product_id),
                INDEX idx_prod_id (product_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);
        await db.query(`ALTER TABLE seller_product_variants MODIFY COLUMN variant_image_url LONGTEXT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE seller_product_variants ADD COLUMN variant_image_urls LONGTEXT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE delivery_agents ADD COLUMN is_online TINYINT DEFAULT 1;`).catch(() => {});
        await db.query(`ALTER TABLE delivery_agents ADD COLUMN is_active TINYINT DEFAULT 1;`).catch(() => {});
        await db.query(`ALTER TABLE products ADD COLUMN return_window_days TINYINT DEFAULT 7;`).catch(() => {});
        await db.query(`ALTER TABLE products ADD COLUMN is_returnable TINYINT DEFAULT 1;`).catch(() => {});
        await db.query(`ALTER TABLE seller_products ADD COLUMN return_window_days TINYINT DEFAULT 7;`).catch(() => {});
        await db.query(`ALTER TABLE seller_products ADD COLUMN is_returnable TINYINT DEFAULT 1;`).catch(() => {});
        await db.query(`ALTER TABLE seller_products ADD COLUMN has_variants TINYINT(1) DEFAULT 0;`).catch(() => {});
        await db.query(`ALTER TABLE order_items ADD COLUMN item_status VARCHAR(50) DEFAULT 'ACTIVE';`).catch(() => {});
        await db.query(`ALTER TABLE order_items ADD COLUMN cancelled_at DATETIME NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_items ADD COLUMN cancellation_reason VARCHAR(255) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE orders ADD COLUMN cancellation_reason VARCHAR(255) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE orders ADD COLUMN cancellation_refund_type VARCHAR(50) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE orders ADD COLUMN cancellation_refund_status VARCHAR(50) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE orders ADD COLUMN cancelled_at DATETIME NULL;`).catch(() => {});
        await db.query(`ALTER TABLE user_wallet_transactions ADD COLUMN source VARCHAR(100) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE user_wallet_transactions MODIFY COLUMN source VARCHAR(100) NULL DEFAULT 'SYSTEM';`).catch(() => {});
        await db.query(`ALTER TABLE user_wallet_transactions ADD COLUMN reference_id VARCHAR(255) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE user_wallet_transactions ADD COLUMN remarks VARCHAR(255) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE user_wallet_transactions ADD COLUMN transaction_type VARCHAR(50) NULL;`).catch(() => {});
        await db.query(`UPDATE user_wallet_transactions SET txn_type = 'debit', transaction_type = 'DEBIT' WHERE remarks LIKE 'Payment for Order%';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns MODIFY COLUMN status VARCHAR(50) DEFAULT 'PENDING';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns MODIFY COLUMN merchant_id INT NULL DEFAULT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns MODIFY COLUMN order_item_id INT NULL DEFAULT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN request_type VARCHAR(50) DEFAULT 'RETURN';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN return_type VARCHAR(50) DEFAULT 'RETURN';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN merchant_id INT NULL DEFAULT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN order_item_id INT NULL DEFAULT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN evidence_images LONGTEXT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN merchant_action VARCHAR(50) DEFAULT 'PENDING';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN admin_action VARCHAR(50) DEFAULT 'PENDING';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN refund_status VARCHAR(50) DEFAULT 'NOT_INITIATED';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN pickup_otp VARCHAR(20) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN delivery_otp VARCHAR(20) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN merchant_notes TEXT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN admin_notes TEXT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN delivery_agent_id INT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN pickup_scheduled_date DATE NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN refund_method VARCHAR(20) DEFAULT 'WALLET';`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN customer_upi_id VARCHAR(100) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN refund_utr VARCHAR(100) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN replacement_order_id INT NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN qc_status VARCHAR(50) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_returns ADD COLUMN qc_remarks VARCHAR(255) NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_items ADD COLUMN is_mlm_distributed TINYINT(1) DEFAULT 0;`).catch(() => {});
        await db.query(`ALTER TABLE order_items ADD COLUMN delivered_at DATETIME NULL;`).catch(() => {});
        await db.query(`ALTER TABLE order_items ADD COLUMN return_window_expiry_date DATETIME NULL;`).catch(() => {});
        await db.query(`ALTER TABLE orders ADD COLUMN is_mlm_distributed TINYINT(1) DEFAULT 0;`).catch(() => {});
        // Fully dynamic auto-fix for any products with variants missing product_attributes
        try {
            const [orphanedProds] = await db.query(`
                SELECT p.id, p.name 
                FROM products p
                JOIN seller_product_variants spv ON spv.product_id = p.id
                WHERE NOT EXISTS (SELECT 1 FROM product_attributes pa WHERE pa.product_id = p.id)
                GROUP BY p.id
            `);
            for (const op of orphanedProds) {
                const [matchedVals] = await db.query(`
                    SELECT av.id FROM attribute_values av 
                    WHERE ? LIKE CONCAT('%', av.value, '%') AND LENGTH(av.value) >= 2
                    LIMIT 2
                `, [op.name]);
                for (const mv of matchedVals) {
                    await db.query(`INSERT IGNORE INTO product_attributes (product_id, attribute_value_id) VALUES (?, ?)`, [op.id, mv.id]);
                }
            }
        } catch (e) {
            console.warn("Dynamic attributes auto-link warning:", e.message);
        }

        console.log("✅ Auto-verified seller_product_variants, delivery_agents, return_window_days, orders, user_wallet_transactions & order_returns columns.");
    } catch (err) {
        console.warn("Table auto-creation warning:", err.message);
    }
}
ensureTablesExist();






app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.use('/uploads', express.static('src/uploads'));
app.use('/uploads', express.static('src/uploads/brand-logos'));
app.use('/uploads/kyc-docs', express.static(path.join(__dirname, 'src/uploads/kyc-docs')));
app.use('/uploads/reviews', express.static(path.join(__dirname, 'src/uploads/reviews')));


// Serve static files
app.use('/public', express.static(path.join(__dirname, 'public')));

// Handle API routes
const shareController = require('./src/Controllers/shareController');

// Public Share Landing, App Links & Deferred Referral Routes
app.get('/.well-known/assetlinks.json', shareController.getAssetLinks);
app.get('/share/product/:id', shareController.renderProductShare);
app.get('/product/:id', shareController.renderProductShare);
app.get('/ref/:code', shareController.renderReferralShare);
app.get('/invite/:code', shareController.renderReferralShare);
app.get('/share/referral/:code', shareController.renderReferralShare);
app.get('/signup', shareController.renderReferralShare);

app.use('/api', apiRouter);


// Test Database Connection
async function testDatabaseConnection() {
  try {
    const connection = await db.getConnection();
    await connection.ping();
    console.log('Connection to the database has been established successfully.');

    // Increase MySQL GROUP_CONCAT limit to prevent truncated JSON string errors
    await connection.query("SET SESSION group_concat_max_len = 1000000").catch(() => {});
    await connection.query("SET GLOBAL group_concat_max_len = 1000000").catch(() => {});

    // Production Safe Migrations for Order Cancellation
    const [columns] = await connection.query("SHOW COLUMNS FROM orders LIKE 'cancellation_reason'");
    if (columns.length === 0) {
      console.log('Running Order Cancellation schema migrations...');
      await connection.query("ALTER TABLE orders ADD COLUMN cancellation_reason VARCHAR(255) DEFAULT NULL");
      await connection.query("ALTER TABLE orders ADD COLUMN cancelled_by ENUM('USER', 'ADMIN') DEFAULT NULL");
      await connection.query("ALTER TABLE orders ADD COLUMN cancelled_at TIMESTAMP NULL DEFAULT NULL");
      console.log("Database updated: Added cancellation columns to 'orders' table successfully.");
    }

    // Auto-migration for user_favorites table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`user_favorites\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`product_id\` INT NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uq_user_product_fav\` (\`user_id\`, \`product_id\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        FOREIGN KEY (\`product_id\`) REFERENCES \`products\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
    console.log("Database verification: user_favorites table checked/created.");

    // Auto-migration for user_business_volume table
    const [bvColumns] = await connection.query("SHOW COLUMNS FROM user_business_volume LIKE 'bv_type'");
    if (bvColumns.length === 0) {
      console.log('Running user_business_volume schema migrations...');
      await connection.query("ALTER TABLE user_business_volume ADD COLUMN bv_type ENUM('SELF', 'DOWNLINE') NOT NULL DEFAULT 'SELF' AFTER notes");
      await connection.query("ALTER TABLE user_business_volume ADD COLUMN source_user_id INT DEFAULT NULL AFTER bv_type");
      await connection.query("ALTER TABLE user_business_volume ADD CONSTRAINT fk_bv_source_user FOREIGN KEY (source_user_id) REFERENCES users(id) ON DELETE SET NULL");
      console.log("Database updated: Added bv_type and source_user_id columns to 'user_business_volume' table successfully.");
    } else {
      console.log("Database verification: user_business_volume columns already verified.");
    }

    // Auto-migration for order_items seller_product_variant_id column
    const [oiVariantCols] = await connection.query("SHOW COLUMNS FROM order_items LIKE 'seller_product_variant_id'").catch(() => [[]]);
    if (oiVariantCols.length === 0) {
      await connection.query("ALTER TABLE order_items ADD COLUMN seller_product_variant_id INT NULL AFTER seller_product_id").catch(() => {});
      console.log("Database updated: Added seller_product_variant_id column to 'order_items' table.");
    }

    // Auto-migration for product_reviews table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`product_reviews\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NULL,
        \`product_id\` INT NOT NULL,
        \`order_id\` INT NULL,
        \`order_item_id\` INT NULL,
        \`seller_product_id\` INT NULL,
        \`rating\` DECIMAL(2,1) NOT NULL DEFAULT 5.0,
        \`review_title\` VARCHAR(255) NULL,
        \`review_text\` TEXT NULL,
        \`media_urls\` JSON NULL,
        \`status\` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'APPROVED',
        \`is_verified_purchase\` TINYINT(1) DEFAULT 1,
        \`created_by_admin\` TINYINT(1) DEFAULT 0,
        \`admin_user_name\` VARCHAR(100) NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY \`idx_product_status\` (\`product_id\`, \`status\`),
        KEY \`idx_user_product\` (\`user_id\`, \`product_id\`)
      ) ENGINE=InnoDB;
    `).catch(err => console.error("Review migration error:", err));

    // Auto-migration for system_settings table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`system_settings\` (
        \`setting_key\` VARCHAR(100) PRIMARY KEY,
        \`setting_value\` TEXT NOT NULL,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `).catch(() => {});

    await connection.query(`
      INSERT IGNORE INTO \`system_settings\` (\`setting_key\`, \`setting_value\`) VALUES ('review_auto_approve', '1')
    `).catch(() => {});

    // Ensure avg_rating & total_reviews on products & seller_products
    const [prodCols] = await connection.query("SHOW COLUMNS FROM products LIKE 'avg_rating'");
    if (prodCols.length === 0) {
      await connection.query("ALTER TABLE products ADD COLUMN avg_rating DECIMAL(3,2) DEFAULT 0.00, ADD COLUMN total_reviews INT DEFAULT 0").catch(() => {});
    }
    const [spCols] = await connection.query("SHOW COLUMNS FROM seller_products LIKE 'avg_rating'");
    if (spCols.length === 0) {
      await connection.query("ALTER TABLE seller_products ADD COLUMN avg_rating DECIMAL(3,2) DEFAULT 0.00, ADD COLUMN total_reviews INT DEFAULT 0").catch(() => {});
    }
    console.log("Database verification: product_reviews & rating system schema verified.");

    // Auto-migration for user binary structure
    console.log("Running auto-migrations for binary schema verification...");
    const [userColumns] = await connection.query("SHOW COLUMNS FROM users");
    const userColNames = userColumns.map(c => c.Field);

    if (!userColNames.includes('binary_placement_id')) {
      await connection.query("ALTER TABLE users ADD COLUMN binary_placement_id INT NULL AFTER sponsor_id");
      console.log("Migration: Added binary_placement_id to users");
    }
    if (!userColNames.includes('binary_position')) {
      await connection.query("ALTER TABLE users ADD COLUMN binary_position ENUM('LEFT', 'RIGHT') NULL AFTER binary_placement_id");
      console.log("Migration: Added binary_position to users");
    }
    if (!userColNames.includes('left_leg_bv')) {
      await connection.query("ALTER TABLE users ADD COLUMN left_leg_bv DECIMAL(15, 2) DEFAULT 0.00 AFTER binary_position");
      console.log("Migration: Added left_leg_bv to users");
    }
    if (!userColNames.includes('right_leg_bv')) {
      await connection.query("ALTER TABLE users ADD COLUMN right_leg_bv DECIMAL(15, 2) DEFAULT 0.00 AFTER left_leg_bv");
      console.log("Migration: Added right_leg_bv to users");
    }
    if (!userColNames.includes('total_matched_bv')) {
      await connection.query("ALTER TABLE users ADD COLUMN total_matched_bv DECIMAL(15, 2) DEFAULT 0.00 AFTER right_leg_bv");
      console.log("Migration: Added total_matched_bv to users");
    }
    if (!userColNames.includes('binary_level_matched')) {
      await connection.query("ALTER TABLE users ADD COLUMN binary_level_matched INT DEFAULT 0 AFTER total_matched_bv");
      console.log("Migration: Added binary_level_matched to users");
    }
    if (!userColNames.includes('binary_placement_preference')) {
      await connection.query("ALTER TABLE users ADD COLUMN binary_placement_preference ENUM('LEFT', 'RIGHT', 'AUTO') DEFAULT 'LEFT' AFTER binary_level_matched");
      console.log("Migration: Added binary_placement_preference to users");
    }
    if (!userColNames.includes('is_default_chain')) {
      await connection.query("ALTER TABLE users ADD COLUMN is_default_chain TINYINT(1) DEFAULT 0 AFTER user_pic");
      console.log("Migration: Added is_default_chain to users");
      // Initialize the root user as part of the default chain
      await connection.query("UPDATE users SET is_default_chain = 1 WHERE id = (SELECT id FROM (SELECT id FROM users ORDER BY id ASC LIMIT 1) as tmp)");
    }

    // Auto-migration for user_binary_bv_entries table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`user_binary_bv_entries\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`source_user_id\` INT NOT NULL,
        \`leg_user_id\` INT NULL,
        \`order_id\` INT NOT NULL DEFAULT 0,
        \`bv_amount\` DECIMAL(15,2) NOT NULL,
        \`leg\` ENUM('LEFT', 'RIGHT') NULL,
        \`depth\` INT NOT NULL DEFAULT 1,
        \`matched_amount\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        FOREIGN KEY (\`source_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
    console.log("Database verification: user_binary_bv_entries table checked/created.");

    // Check if matched_amount column exists in user_binary_bv_entries (in case table existed but column was missing)
    const [bvEntryColumns] = await connection.query("SHOW COLUMNS FROM user_binary_bv_entries LIKE 'matched_amount'");
    if (bvEntryColumns.length === 0) {
      await connection.query("ALTER TABLE user_binary_bv_entries ADD COLUMN matched_amount DECIMAL(15, 2) NOT NULL DEFAULT 0.00 AFTER depth");
      console.log("Migration: Added matched_amount to user_binary_bv_entries");
    }

    const [bvEntryLegColumns] = await connection.query("SHOW COLUMNS FROM user_binary_bv_entries LIKE 'leg_user_id'");
    if (bvEntryLegColumns.length === 0) {
      await connection.query("ALTER TABLE user_binary_bv_entries ADD COLUMN leg_user_id INT NULL AFTER source_user_id");
      console.log("Migration: Added leg_user_id to user_binary_bv_entries");
    }

    // Ensure leg column can be NULL in case it was NOT NULL in older versions
    await connection.query("ALTER TABLE user_binary_bv_entries MODIFY COLUMN leg ENUM('LEFT', 'RIGHT') NULL");

    // Add index if not exists
    const [indexes] = await connection.query("SHOW INDEX FROM user_binary_bv_entries WHERE Key_name = 'idx_user_leg_depth'");
    if (indexes.length === 0) {
      await connection.query("ALTER TABLE user_binary_bv_entries ADD INDEX idx_user_leg_depth (user_id, leg_user_id, depth)");
      console.log("Migration: Added index idx_user_leg_depth to user_binary_bv_entries");
    }

    // Auto-migration for binary_matching_payouts table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`binary_matching_payouts\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`matched_bv\` DECIMAL(15, 2) NOT NULL,
        \`payout_percentage\` DECIMAL(5, 2) NOT NULL,
        \`payout_amount\` DECIMAL(15, 2) NOT NULL,
        \`remarks\` VARCHAR(255),
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
    console.log("Database verification: binary_matching_payouts table checked/created.");

    // Auto-migration for setting key: min_withdrawal_limit
    const [existingSetting] = await connection.query("SELECT * FROM app_settings WHERE setting_key = 'min_withdrawal_limit'");
    if (existingSetting.length === 0) {
      await connection.query(`
        INSERT INTO app_settings (setting_key, setting_value, description) 
        VALUES ('min_withdrawal_limit', '100', 'Minimum wallet withdrawal amount to bank account')
      `);
      console.log("Migration: Added min_withdrawal_limit setting (default 100).");
    }

    // Auto-migration for setting key: payout_mode
    const [existingPayoutMode] = await connection.query("SELECT * FROM app_settings WHERE setting_key = 'payout_mode'");
    if (existingPayoutMode.length === 0) {
      await connection.query(`
        INSERT INTO app_settings (setting_key, setting_value, description) 
        VALUES ('payout_mode', 'manual', 'Payout Mode (manual or automatic)')
      `);
      console.log("Migration: Added payout_mode setting (default manual).");
    }

    // Auto-migration for Dynamic Admin Invoice Settings (Company Name, Address, GSTIN, Tagline)
    const invoiceDefaults = [
      { key: 'invoice_admin_name', val: 'EARN24', desc: 'Official Seller Name on Admin Order Invoices' },
      { key: 'invoice_admin_tagline', val: 'SHOP MORE | EARN MORE | HELP MORE', desc: 'Company Tagline on Invoices' },
      { key: 'invoice_admin_address', val: 'Ground Floor, Galfarbari Badi Maszid,\nGalfarbari More, Near Kumardhubi Hospital,\nP.O. Kumardhubi, Egyarkund, Kumardhubi,\nDhanbad, Jharkhand – 828203 (India)', desc: 'Official Seller Registered Address on Admin Invoices' },
      { key: 'invoice_admin_gstin', val: '20EIMPK5093M1ZU', desc: 'Official GSTIN Number on Admin Invoices' },
      { key: 'invoice_admin_email', val: 'support@earn24.in', desc: 'Support Email on Invoices' }
    ];
    for (const item of invoiceDefaults) {
      const [exists] = await connection.query("SELECT id FROM app_settings WHERE setting_key = ?", [item.key]);
      if (exists.length === 0) {
        await connection.query(
          "INSERT INTO app_settings (setting_key, setting_value, description) VALUES (?, ?, ?)",
          [item.key, item.val, item.desc]
        ).catch(() => {});
      }
    }

    // Auto-migration for KYC document upload columns
    const [kycColumns] = await connection.query("SHOW COLUMNS FROM user_kyc LIKE 'pan_card_doc'");
    if (kycColumns.length === 0) {
      console.log('Running user_kyc document columns migration...');
      await connection.query("ALTER TABLE user_kyc ADD COLUMN pan_card_doc VARCHAR(500) NULL COMMENT 'Path to uploaded PAN card image' AFTER bank_name");
      await connection.query("ALTER TABLE user_kyc ADD COLUMN aadhaar_card_doc VARCHAR(500) NULL COMMENT 'Path to uploaded Aadhaar card image' AFTER pan_card_doc");
      await connection.query("ALTER TABLE user_kyc ADD COLUMN bank_passbook_doc VARCHAR(500) NULL COMMENT 'Path to uploaded Bank Passbook image' AFTER aadhaar_card_doc");
      console.log("Migration: Added pan_card_doc, aadhaar_card_doc, bank_passbook_doc to user_kyc table.");
    } else {
      console.log("Database verification: user_kyc document columns already exist.");
    }

    // Auto-migration for user_withdraw_requests table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`user_withdraw_requests\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`amount\` DECIMAL(12,2) NOT NULL,
        \`status\` ENUM('PENDING', 'APPROVED', 'REJECTED') DEFAULT 'PENDING',
        \`bank_details_snapshot\` JSON NOT NULL COMMENT 'Snapshot of approved bank info at the time of request',
        \`utr_number\` VARCHAR(100) NULL COMMENT 'Bank transaction ID entered by Admin on approval',
        \`admin_remarks\` TEXT NULL COMMENT 'Rejection reason or approval notes',
        \`requested_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`processed_at\` TIMESTAMP NULL,
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`)
      ) ENGINE=InnoDB;
    `);
    console.log("Database verification: user_withdraw_requests table checked/created.");

    // In case the table already existed but without the new columns, perform auto-migration
    const [withdrawColumns] = await connection.query("SHOW COLUMNS FROM user_withdraw_requests LIKE 'bank_details_snapshot'");
    if (withdrawColumns.length === 0) {
      console.log('Running user_withdraw_requests table columns migration...');
      await connection.query("ALTER TABLE user_withdraw_requests ADD COLUMN bank_details_snapshot JSON NULL COMMENT 'Snapshot of approved bank info at the time of request' AFTER status");
      await connection.query("ALTER TABLE user_withdraw_requests ADD COLUMN utr_number VARCHAR(100) NULL COMMENT 'Bank transaction ID entered by Admin on approval' AFTER bank_details_snapshot");
      await connection.query("ALTER TABLE user_withdraw_requests ADD COLUMN admin_remarks TEXT NULL COMMENT 'Rejection reason or approval notes' AFTER utr_number");
      console.log("Migration: Added bank_details_snapshot, utr_number, admin_remarks to user_withdraw_requests table.");
    } else {
      console.log("Database verification: user_withdraw_requests columns already exist.");
    }

    // Auto-migration for order_items table to add purchase_price and gst_percentage snapshots
    const [orderItemColumns] = await connection.query("SHOW COLUMNS FROM order_items LIKE 'purchase_price'");
    if (orderItemColumns.length === 0) {
      console.log('Running order_items purchase_price and gst_percentage snapshots migration...');
      await connection.query("ALTER TABLE order_items ADD COLUMN purchase_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00 AFTER price_per_unit");
      await connection.query("ALTER TABLE order_items ADD COLUMN gst_percentage DECIMAL(5, 2) NOT NULL DEFAULT 0.00 AFTER purchase_price");
      
      // Backfill historical rows
      await connection.query(`
        UPDATE order_items oi
        JOIN seller_products sp ON oi.seller_product_id = sp.id
        JOIN products p ON sp.product_id = p.id
        LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
        SET oi.purchase_price = sp.purchase_price, oi.gst_percentage = IFNULL(h.gst_percentage, 0.00)
        WHERE oi.purchase_price = 0.00 AND oi.gst_percentage = 0.00
      `);
      console.log("Migration: Added purchase_price and gst_percentage columns to order_items and backfilled historical records.");
    } else {
      console.log("Database verification: order_items purchase_price snapshot column already exists.");
    }

    // Auto-migration for merchants table document and status columns
    const [merchantCols] = await connection.query("SHOW COLUMNS FROM merchants");
    const mColNames = merchantCols.map(c => c.Field);
    if (!mColNames.includes('aadhaar_card_doc')) {
      await connection.query("ALTER TABLE merchants ADD COLUMN aadhaar_card_doc VARCHAR(500) NULL");
      console.log("Migration: Added aadhaar_card_doc to merchants table.");
    }
    if (!mColNames.includes('pan_card_doc')) {
      await connection.query("ALTER TABLE merchants ADD COLUMN pan_card_doc VARCHAR(500) NULL");
      console.log("Migration: Added pan_card_doc to merchants table.");
    }
    if (!mColNames.includes('gst_cert_doc')) {
      await connection.query("ALTER TABLE merchants ADD COLUMN gst_cert_doc VARCHAR(500) NULL");
      console.log("Migration: Added gst_cert_doc to merchants table.");
    }
    if (!mColNames.includes('bank_passbook_doc')) {
      await connection.query("ALTER TABLE merchants ADD COLUMN bank_passbook_doc VARCHAR(500) NULL");
      console.log("Migration: Added bank_passbook_doc to merchants table.");
    }
    if (!mColNames.includes('admin_approval_status')) {
      await connection.query("ALTER TABLE merchants ADD COLUMN admin_approval_status ENUM('PENDING', 'APPROVED', 'REJECTED') DEFAULT 'APPROVED'");
      console.log("Migration: Added admin_approval_status to merchants table.");
    }
    if (!mColNames.includes('is_deleted')) {
      await connection.query("ALTER TABLE merchants ADD COLUMN is_deleted TINYINT(1) DEFAULT 0");
      console.log("Migration: Added is_deleted to merchants table.");
    }

    // Clean up duplicate historical sync entries in user_wallet_transactions
    try {
      await connection.query(`
        DELETE uwt_dup FROM user_wallet_transactions uwt_dup
        WHERE uwt_dup.remarks LIKE '%Order Item #%'
          AND EXISTS (
            SELECT 1 FROM (SELECT * FROM user_wallet_transactions) uwt_orig
            WHERE uwt_orig.user_id = uwt_dup.user_id
              AND uwt_orig.id != uwt_dup.id
              AND uwt_orig.amount = uwt_dup.amount
              AND uwt_orig.source = 'level_income'
              AND uwt_orig.remarks LIKE '%from Order #%'
              AND ABS(TIMESTAMPDIFF(MINUTE, uwt_orig.created_at, uwt_dup.created_at)) <= 10
          )
      `);
      console.log("Migration: Cleaned up duplicate wallet cashback entries.");
    } catch (e) {
      console.warn("Could not clean up duplicate wallet entries:", e.message);
    }

    // Sync historical profit ledger records into user_wallet_transactions
    console.log("Checking and syncing historical profit ledger records to user_wallet_transactions...");
    await connection.query(`
      INSERT INTO user_wallet_transactions (user_id, txn_type, amount, source, reference_id, remarks, created_at)
      SELECT 
        pdl.user_id, 
        'credit' AS txn_type, 
        pdl.amount_credited AS amount, 
        'level_income' AS source, 
        CONCAT('ORDER_ITEM_', pdl.order_item_id) AS reference_id, 
        CONCAT(REPLACE(pdl.distribution_type, '_', ' '), ' from Order Item #', pdl.order_item_id) AS remarks, 
        pdl.transaction_date AS created_at
      FROM profit_distribution_ledger pdl
      LEFT JOIN order_items oi ON pdl.order_item_id = oi.id
      LEFT JOIN user_wallet_transactions uwt 
        ON uwt.user_id = pdl.user_id 
        AND (
          uwt.reference_id = CONCAT('ORDER_ITEM_', pdl.order_item_id)
          OR uwt.reference_id = CONCAT('ORDER_', oi.order_id)
          OR uwt.remarks LIKE CONCAT('%from Order #', oi.order_id)
        )
      WHERE uwt.id IS NULL
    `);
    console.log("Migration: Historical profit ledger records successfully synced to user_wallet_transactions.");

    // Auto-migration: Drop legacy cart_product_unique index on cart_items table so multiple variants can exist in cart
    try {
      await connection.query("ALTER TABLE cart_items DROP INDEX cart_product_unique");
      console.log("✅ Migration: Successfully dropped legacy cart_product_unique constraint from cart_items.");
    } catch (e) {
      // Index already dropped
    }
    try {
      await connection.query("ALTER TABLE cart_items DROP INDEX unique_cart_product");
    } catch (e) {}
    try {
      await connection.query("ALTER TABLE cart_items DROP INDEX cart_id_seller_product_id");
    } catch (e) {}
    try {
      const [cartIndexes] = await connection.query("SHOW INDEX FROM cart_items WHERE Key_name != 'PRIMARY' AND Non_unique = 0");
      for (const idx of cartIndexes) {
        if (idx.Key_name !== 'PRIMARY') {
          try {
            await connection.query(`ALTER TABLE cart_items DROP INDEX \`${idx.Key_name}\``);
            console.log(`✅ Migration: Dropped restrictive unique index ${idx.Key_name} from cart_items.`);
          } catch (err) {}
        }
      }
    } catch (e) {}

    // Auto-migration for Warehouse / Merchant Pickup Handshake and Rider Assignment
    try {
      const safeAddCol = async (tbl, col, def) => {
        try {
          const [rows] = await connection.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
            [tbl, col]
          );
          if (!rows || rows.length === 0) {
            await connection.query(`ALTER TABLE \`${tbl}\` ADD COLUMN \`${col}\` ${def}`);
            console.log(`✅ Migration: Added column ${col} to ${tbl}`);
          }
        } catch (err) {
          await connection.query(`ALTER TABLE \`${tbl}\` ADD COLUMN \`${col}\` ${def}`).catch(() => {});
        }
      };

      await safeAddCol('orders', 'assignment_status', "VARCHAR(50) DEFAULT 'PENDING_ACCEPTANCE'");
      await safeAddCol('orders', 'pickup_otp', "VARCHAR(10) NULL");
      await safeAddCol('orders', 'pickup_status', "VARCHAR(50) DEFAULT 'PENDING'");
      await safeAddCol('orders', 'rejection_reason', "VARCHAR(255) NULL");
      await safeAddCol('orders', 'last_rejected_by_agent_id', "INT NULL");

      await safeAddCol('orders', 'picked_up_at', "DATETIME NULL");
      await safeAddCol('orders', 'assigned_at', "DATETIME NULL");
      await safeAddCol('orders', 'tracking_number', "VARCHAR(100) NULL");
      await safeAddCol('orders', 'courier_name', "VARCHAR(100) NULL");
      await safeAddCol('orders', 'dispatch_mode', "ENUM('LOCAL_RIDER', 'SHIPROCKET_COURIER') DEFAULT 'LOCAL_RIDER'");
      await safeAddCol('order_returns', 'assigned_at', "DATETIME NULL");

      await safeAddCol('order_items', 'pickup_otp', "VARCHAR(10) NULL");
      await safeAddCol('order_items', 'pickup_status', "VARCHAR(50) DEFAULT 'PENDING'");
      await safeAddCol('order_items', 'picked_up_at', "DATETIME NULL");

      // Sync existing picked up orders if orders.picked_up_at is NULL
      await connection.query(`
        UPDATE orders o
        JOIN (
          SELECT order_id, MIN(picked_up_at) as min_picked 
          FROM order_items 
          WHERE picked_up_at IS NOT NULL 
          GROUP BY order_id
        ) oi ON o.id = oi.order_id
        SET o.picked_up_at = oi.min_picked
        WHERE o.picked_up_at IS NULL
      `).catch(() => {});

      console.log('✅ Migration: Warehouse Pickup & Rider Assignment schema verified.');
    } catch (migErr) {
      console.error('Migration warning (non-fatal):', migErr.message);
    }

    // Auto-migration for user_suggestions table (Suggestion Box)
    try {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`user_suggestions\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`user_id\` INT NOT NULL,
          \`category\` VARCHAR(60) NOT NULL DEFAULT 'Other',
          \`subject\` VARCHAR(150) NOT NULL DEFAULT '',
          \`message\` TEXT NOT NULL,
          \`status\` ENUM('NEW', 'REVIEWED', 'IN_PROGRESS', 'IMPLEMENTED', 'CLOSED') DEFAULT 'NEW',
          \`admin_note\` TEXT NULL,
          \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_user_suggestions_user_id (user_id),
          INDEX idx_user_suggestions_status (status)
        ) ENGINE=InnoDB
      `);
      console.log('✅ Migration: user_suggestions table verified.');
    } catch (suggErr) {
      console.warn('Migration warning (user_suggestions):', suggErr.message);
    }

    connection.release();
  } catch (error) {
    console.error('Unable to connect to the database:', error);
  }
}
testDatabaseConnection();

// Initialize Scheduled MLM Jobs
scheduleQualificationJob();
scheduleFundJob();
scheduleBinaryMatchingJob();
require('./src/jobs/mlmDistributionJob');
console.log('Scheduled MLM cron jobs have been initialized.');


// Server Port
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log("Current Time:", moment().tz("Asia/Kolkata").format());
  console.log(`Server is running on port ${PORT}`);
});


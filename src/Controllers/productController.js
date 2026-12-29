// // Controllers/productController.js
// const db = require('../../db');
// const Product = require('../Models/productModel');
// const slugify = require('../utils/slugify');
// const path = require('path');

// // Helper to delete files safely
// const deleteFile = (filePath) => {
//     if (!filePath) return;
//     const fullPath = path.join(process.cwd(), filePath.startsWith('/') ? filePath.substring(1) : filePath);
//     if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
// };

// // Admin adds a new product type to the master catalog
// exports.createMasterProduct = async (req, res) => {
//     // This route should be protected for Admins only
//   try {
//     const {
//       name, categoryId, subcategoryId, brandId, hsnCodeId, description,
//     } = req.body;

//     const mainImage = req.files?.main_image?.[0];
//     const galleryImages = req.files?.gallery_images || [];

//     if (!name || !categoryId || !brandId || !hsnCodeId || !mainImage) {
//         // Clean up any uploaded files if validation fails
//         if(mainImage) deleteFile(mainImage.path);
//         galleryImages.forEach(file => deleteFile(file.path));
//         return res.status(400).json({ status: false, message: 'Name, Category, Brand, HSN, and a Main Image are required.' });
//     }

//     const slug = slugify(name, { lower: true, strict: true });

//     // Check if a product with the same slug already exists
//     const [existing] = await db.query('SELECT id FROM products WHERE slug = ? AND is_deleted = FALSE', [slug]);
//     if (existing.length > 0) {
//         if(mainImage) deleteFile(mainImage.path);
//         galleryImages.forEach(file => deleteFile(file.path));
//         return res.status(409).json({ status: false, message: 'A product with this name already exists.' });
//     }

//     const mainImageUrl = '/' + path.relative(process.cwd(), mainImage.path).replace(/\\/g, '/');
//     const galleryImageUrls = galleryImages.map(file => '/' + path.relative(process.cwd(), file.path).replace(/\\/g, '/'));

//     // Admin-added products are pre-approved and active
//     const query = `INSERT INTO products (name, slug, category_id, subcategory_id, brand_id, hsn_code_id, description, main_image_url, gallery_image_urls, is_approved, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
//     const [result] = await db.query(query, [name, slug, categoryId, subcategoryId, brandId, hsnCodeId, description, mainImageUrl, JSON.stringify(galleryImageUrls), true, true]);

//     res.status(201).json({ status: true, message: "Master product created successfully", productId: result.insertId });

//   } catch (error) {
//     console.error("Error creating master product:", error);
//     res.status(500).json({ status: false, message: "An error occurred." });
//   }
// };

// // // Admin gets a list of all master products (for linking to sellers)
// // exports.getAllMasterProducts = async (req, res) => {
// //   // We will add full pagination and search here
// //   try {
// //     const page = parseInt(req.query.page, 10) || 1;
// //     const limit = parseInt(req.query.limit, 10) || 10;
// //     const search = req.query.search || '';
// //     const offset = (page - 1) * limit;
// //     const searchPattern = `%${search}%`;

// //     const dataQuery = `
// //         SELECT p.id, p.name, b.name as brand_name, c.name as category_name, p.is_approved, p.is_active
// //         FROM products p
// //         LEFT JOIN brands b ON p.brand_id = b.id
// //         LEFT JOIN product_categories c ON p.category_id = c.id
// //         WHERE p.is_deleted = FALSE AND (p.name LIKE ? OR b.name LIKE ?)
// //         ORDER BY p.created_at DESC
// //         LIMIT ? OFFSET ?
// //     `;
// //     const [rows] = await db.query(dataQuery, [searchPattern, searchPattern, limit, offset]);

// //     const countQuery = `
// //         SELECT COUNT(*) as total FROM products p
// //         LEFT JOIN brands b ON p.brand_id = b.id
// //         WHERE p.is_deleted = FALSE AND (p.name LIKE ? OR b.name LIKE ?)
// //     `;
// //     const [countRows] = await db.query(countQuery, [searchPattern, searchPattern]);
// //     const totalRecords = countRows[0].total;

// //     res.status(200).json({
// //         status: true,
// //         data: rows,
// //         pagination: {
// //             currentPage: page,
// //             totalPages: Math.ceil(totalRecords / limit),
// //             totalRecords
// //         }
// //     });
// //   } catch (error) {
// //     console.error("Error fetching master products:", error);
// //     res.status(500).json({ status: false, message: "An error occurred." });
// //   }
// // };

// // Get all master products with search, pagination, and GST percentage
// exports.getAllMasterProducts = async (req, res) => {
//   try {
//     const page = parseInt(req.query.page, 10) || 1;
//     const limit = parseInt(req.query.limit, 10) || 10;
//     const search = req.query.search || '';
//     const offset = (page - 1) * limit;
//     const searchPattern = `%${search}%`;

//     // The query now joins with hsn_codes to get the gst_percentage
//     const dataQuery = `
//         SELECT
//             p.id,
//             p.name,
//             b.name as brand_name,
//             c.name as category_name,
//             p.is_approved,
//             p.is_active,
//             h.gst_percentage
//         FROM products p
//         LEFT JOIN brands b ON p.brand_id = b.id
//         LEFT JOIN product_categories c ON p.category_id = c.id
//         LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
//         WHERE
//             p.is_deleted = FALSE
//             AND p.is_active = TRUE
//             AND p.is_approved = TRUE
//             AND (p.name LIKE ? OR b.name LIKE ?)
//         ORDER BY p.created_at DESC
//         LIMIT ? OFFSET ?
//     `;
//     const [rows] = await db.query(dataQuery, [searchPattern, searchPattern, limit, offset]);

//     const countQuery = `
//         SELECT COUNT(*) as total
//         FROM products p
//         LEFT JOIN brands b ON p.brand_id = b.id
//         WHERE
//             p.is_deleted = FALSE
//             AND p.is_active = TRUE
//             AND p.is_approved = TRUE
//             AND (p.name LIKE ? OR b.name LIKE ?)
//     `;
//     const [countRows] = await db.query(countQuery, [searchPattern, searchPattern]);
//     const totalRecords = countRows[0].total;

//     res.status(200).json({
//         status: true,
//         data: rows,
//         pagination: {
//             currentPage: page,
//             totalPages: Math.ceil(totalRecords / limit),
//             totalRecords: totalRecords,
//             limit: limit
//         }
//     });
//   } catch (error) {
//     console.error("Error fetching master products:", error);
//     res.status(500).json({ status: false, message: "An error occurred." });
//   }
// };

const db = require("../../db");
const Product = require("../Models/productModel");
const slugify = require("../utils/slugify");
const path = require("path");
const fs = require("fs");
const { attachVariantBv, buildVariantBvSqlExpr } = require("../utils/bvCalculator");
const { invalidateHomeCache } = require("../utils/homeCache");

const safeJsonParse = (input, fallback = []) => {
  if (!input) return fallback;
  if (typeof input !== 'string') return Array.isArray(input) ? input : fallback;
  try {
    return JSON.parse(input);
  } catch (e) {
    return fallback;
  }
};

// Auto-migrate missing warranty & return policy columns in seller_products and product_subcategories tables on MySQL server
const ensureWarrantyColumns = async () => {
  try {
    await db.query("SET SESSION group_concat_max_len = 100000").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN warranty_type VARCHAR(50) NULL DEFAULT 'no_warranty'").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN warranty_months INT NULL DEFAULT 0").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN warranty_covered_by VARCHAR(255) NULL").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN warranty_period VARCHAR(100) NULL").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN has_return_policy TINYINT(1) NULL DEFAULT NULL").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN return_window_days INT NULL DEFAULT 7").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN is_replacement_available TINYINT(1) NULL DEFAULT NULL").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN replacement_window_days INT NULL DEFAULT 7").catch(() => {});
    await db.query("ALTER TABLE seller_products ADD COLUMN is_cod_available TINYINT(1) DEFAULT 1").catch(() => {});

    await db.query("ALTER TABLE product_subcategories ADD COLUMN has_return_policy TINYINT(1) NULL DEFAULT 1").catch(() => {});
    await db.query("ALTER TABLE product_subcategories ADD COLUMN return_window_days INT NULL DEFAULT 7").catch(() => {});
    await db.query("ALTER TABLE product_subcategories ADD COLUMN is_replacement_available TINYINT(1) NULL DEFAULT 1").catch(() => {});
    await db.query("ALTER TABLE product_subcategories ADD COLUMN replacement_window_days INT NULL DEFAULT 7").catch(() => {});
  } catch (e) {
    // Columns exist
  }
};
ensureWarrantyColumns();

// Helper function to safely delete files
const deleteFile = (filePath) => {
  if (!filePath) return;
  const fullPath = path.join(
    process.cwd(),
    filePath.startsWith("/") ? filePath.substring(1) : filePath,
  );
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, (err) => {
      if (err) console.error("Error deleting file:", fullPath, err);
    });
  }
};

// Admin adds a new product type to the master catalog--- Old before server
// exports.createMasterProduct = async (req, res) => {
//     try {
//         const {
//             name, categoryId, subcategoryId, brandId, hsnCodeId, description, attributeValueIds
//         } = req.body;

//         const mainImage = req.files?.main_image?.[0];
//         const galleryImages = req.files?.gallery_images || [];

//         if (!name || !categoryId || !brandId || !hsnCodeId || !mainImage) {
//             if (mainImage) deleteFile(mainImage.path);
//             galleryImages.forEach(file => deleteFile(file.path));
//             return res.status(400).json({ status: false, message: 'Name, Category, Brand, HSN, and a Main Image are required.' });
//         }

//         const slug = slugify(name, { lower: true, strict: true });

//         const [existing] = await db.query('SELECT id FROM products WHERE slug = ? AND is_deleted = FALSE', [slug]);
//         if (existing.length > 0) {
//             if (mainImage) deleteFile(mainImage.path);
//             galleryImages.forEach(file => deleteFile(file.path));
//             return res.status(409).json({ status: false, message: 'A product with this name already exists.' });
//         }

//         // --- THIS IS YOUR CORRECTED URL LOGIC ---
//         const getRelativeUrl = (file) => {
//             const fullPath = file.path;
//             const uploadsIndex = fullPath.indexOf('uploads');
//             if (uploadsIndex === -1) return null; // Should not happen with correct setup
//             return '/' + fullPath.substring(uploadsIndex).replace(/\\/g, '/');
//         };

//         const mainImageUrl = getRelativeUrl(mainImage);
//         const galleryImageUrls = galleryImages.map(file => getRelativeUrl(file));
//         // --- END OF CORRECTION ---

//         const connection = await db.getConnection();
//         try {
//             await connection.beginTransaction();

//             const productQuery = `INSERT INTO products (name, slug, category_id, subcategory_id, brand_id, hsn_code_id, description, main_image_url, gallery_image_urls, is_approved, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
//             const [result] = await connection.query(productQuery, [name, slug, categoryId, subcategoryId, brandId, hsnCodeId, description, mainImageUrl, JSON.stringify(galleryImageUrls), true, true]);
//             const newProductId = result.insertId;

//             // If attributeValueIds are provided, link them to the new product
//             if (attributeValueIds && attributeValueIds.length > 0) {
//                 // Ensure it's an array, as FormData can send a single value as a string
//                 const ids = Array.isArray(attributeValueIds) ? attributeValueIds : [attributeValueIds];

//                 const productAttributeQuery = `INSERT INTO product_attributes (product_id, attribute_value_id) VALUES ?`;
//                 const productAttributeValues = ids.map(valueId => [newProductId, valueId]);
//                 await connection.query(productAttributeQuery, [productAttributeValues]);
//             }

//             await connection.commit();
//             res.status(201).json({ status: true, message: "Master product created successfully", productId: newProductId });

//         } catch (error) {
//             await connection.rollback();
//             // Rethrow the error to be caught by the outer catch block
//             throw error;
//         } finally {
//             if (connection) connection.release();
//         }

//     } catch (error) {
//         // This outer catch will now handle errors from the transaction block as well
//         // and clean up any uploaded files.
//         if (req.files?.main_image?.[0]) deleteFile(req.files.main_image[0].path);
//         (req.files?.gallery_images || []).forEach(file => deleteFile(file.path));

//         console.error("Error creating master product:", error);
//         res.status(500).json({ status: false, message: "An error occurred during product creation." });
//     }
// };

// Admin adds a new product type to the master catalog
exports.createMasterProduct = async (req, res) => {
  try {
    const {
      name,
      categoryId,
      subcategoryId,
      brandId,
      hsnCodeId,
      description,
      attributeValueIds,
    } = req.body;

    const mainImage = req.files?.main_image?.[0];
    const galleryImages = req.files?.['gallery_images[]'] || req.files?.gallery_images || [];

    // 1. Basic Validation
    if (!name || !categoryId || !brandId || !hsnCodeId || !mainImage) {
      if (mainImage) deleteFile(mainImage.path);
      galleryImages.forEach((file) => deleteFile(file.path));
      return res
        .status(400)
        .json({
          status: false,
          message: "Name, Category, Brand, HSN, and a Main Image are required.",
        });
    }

    const slug = slugify(name, { lower: true, strict: true });

    // 2. Check for Duplicates
    const [existing] = await db.query(
      "SELECT id FROM products WHERE slug = ? AND is_deleted = FALSE",
      [slug],
    );
    if (existing.length > 0) {
      if (mainImage) deleteFile(mainImage.path);
      galleryImages.forEach((file) => deleteFile(file.path));
      return res
        .status(409)
        .json({
          status: false,
          message: "A product with this name already exists.",
        });
    }

    // 3. Helper to format Image URLs
    const getRelativeUrl = (file) => {
      const fullPath = file.path;
      const uploadsIndex = fullPath.indexOf("uploads");
      if (uploadsIndex === -1) return null;
      return "/" + fullPath.substring(uploadsIndex).replace(/\\/g, "/");
    };

    const mainImageUrl = getRelativeUrl(mainImage);
    const galleryImageUrls = galleryImages.map((file) => getRelativeUrl(file));

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const isUniversal = req.body.delivery_type === 'universal' || req.body.is_universal_pincode === 1 || req.body.is_universal_pincode === '1' || req.body.is_universal_pincode === true || req.body.is_universal_pincode === 'true' || req.body.is_pan_india === '1' || req.body.is_pan_india === true || req.body.delivery_type === undefined ? 1 : 0;

      // 4. Insert Product
      const productQuery = `INSERT INTO products (name, slug, category_id, subcategory_id, brand_id, hsn_code_id, description, main_image_url, gallery_image_urls, is_approved, is_active, is_universal_pincode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      const [result] = await connection.query(productQuery, [
        name,
        slug,
        categoryId,
        subcategoryId,
        brandId,
        hsnCodeId,
        description,
        mainImageUrl,
        JSON.stringify(galleryImageUrls),
        true,
        true,
        isUniversal
      ]);
      const newProductId = result.insertId;

      // 5. Handle Attributes (CORRECTED LOGIC)
      if (attributeValueIds) {
        let ids = attributeValueIds;

        // FIX: FormData often sends arrays as JSON strings (e.g., '["6"]') or single strings (e.g., "6")
        if (typeof ids === "string") {
          try {
            // Check if it looks like a JSON array
            if (ids.trim().startsWith("[")) {
              ids = JSON.parse(ids);
            } else {
              // It's a single value string
              ids = [ids];
            }
          } catch (e) {
            // Fallback: If parse fails, treat as single value
            ids = [ids];
          }
        } else if (!Array.isArray(ids)) {
          // It's a single number/value, wrap in array
          ids = [ids];
        }

        // Sanitize: Filter out empty values
        ids = ids.filter(
          (val) => val !== null && val !== "" && val !== undefined,
        );

        if (ids.length > 0) {
          const productAttributeQuery = `INSERT INTO product_attributes (product_id, attribute_value_id) VALUES ?`;

          // Map to [[productId, valueId], [productId, valueId]]
          const productAttributeValues = ids.map((valueId) => {
            // Extra safety: If valueId is still an array (e.g. [[6]]), grab the first element
            const finalId = Array.isArray(valueId) ? valueId[0] : valueId;
            return [newProductId, finalId];
          });

          await connection.query(productAttributeQuery, [
            productAttributeValues,
          ]);
        }
      }

      await connection.commit();
      invalidateHomeCache();
      res
        .status(201)
        .json({
          status: true,
          message: "Master product created successfully",
          productId: newProductId,
        });
    } catch (error) {
      await connection.rollback();
      throw error; // Re-throw to be caught by outer catch
    } finally {
      if (connection) connection.release();
    }
  } catch (error) {
    // Cleanup files on error
    if (req.files?.main_image?.[0]) deleteFile(req.files.main_image[0].path);
    (req.files?.['gallery_images[]'] || req.files?.gallery_images || []).forEach((file) => deleteFile(file.path));

    console.error("Error creating master product:", error);
    res
      .status(500)
      .json({
        status: false,
        message: "An error occurred during product creation.",
        error: error.message,
      });
  }
};

// === THIS IS THE FINAL, COMPLETE, AND CORRECT VERSION OF THIS FUNCTION === local code perfect working
// exports.getAllMasterProducts = async (req, res) => {
//   try {
//     const page = parseInt(req.query.page, 10) || 1;
//     const limit = parseInt(req.query.limit, 10) || 10;
//     const search = req.query.search || '';
//     const offset = (page - 1) * limit;
//     const searchPattern = `%${search}%`;

//     // --- THIS IS THE CORRECTED DATA QUERY ---
//     // It now correctly selects ALL required fields: main_image_url, description, and the aggregated attributes.
//     const dataQuery = `
//       SELECT
//           p.id,
//           p.name,
//           p.description,
//           p.main_image_url,
//           b.name as brand_name,
//           h.gst_percentage,
//           c.name as category_name,
//           sc.name as subcategory_name,
//           p.is_active,
//           -- This aggregates all attributes for the product into a single JSON array string
//           (
//             SELECT CONCAT('[', GROUP_CONCAT(
//               JSON_OBJECT(
//                 'attribute_name', attr.name,
//                 'value', av.value
//               )
//             ), ']')
//             FROM product_attributes pa
//             JOIN attribute_values av ON pa.attribute_value_id = av.id
//             JOIN attributes attr ON av.attribute_id = a.id
//             WHERE pa.product_id = p.id
//           ) as attributes,
//           -- This creates the user-friendly display name for dropdowns
//           CONCAT(
//               p.name,
//               ' (Brand: ', b.name, ')',
//               IFNULL(
//                   (SELECT CONCAT(' (', GROUP_CONCAT(av.value SEPARATOR ', '), ')')
//                    FROM product_attributes pa
//                    JOIN attribute_values av ON pa.attribute_value_id = av.id
//                    WHERE pa.product_id = p.id
//                   ),
//                   ''
//               )
//           ) as display_name
//       FROM products p
//       LEFT JOIN brands b ON p.brand_id = b.id
//       LEFT JOIN product_categories c ON p.category_id = c.id
//       LEFT JOIN product_subcategories sc ON p.subcategory_id = sc.id
//       LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
//       LEFT JOIN attributes a ON TRUE -- This is a trick to make the alias 'a' available in the subquery
//       WHERE
//           p.is_deleted = FALSE
//           AND p.is_approved = TRUE
//           AND (p.name LIKE ? OR b.name LIKE ?)
//       GROUP BY p.id -- Grouping is essential for the GROUP_CONCAT to work correctly
//       ORDER BY p.created_at DESC
//       LIMIT ? OFFSET ?
//     `;
//     const [rows] = await db.query(dataQuery, [searchPattern, searchPattern, limit, offset]);

//     // Parse the attributes string back into a JSON object for each product
//     const dataWithParsedAttributes = rows.map(product => ({
//         ...product,
//         // The attributes field is a string from the DB, so we parse it.
//         // If it's null or invalid JSON, default to an empty array.
//         attributes: product.attributes ? JSON.parse(product.attributes) : []
//     }));

//     const countQuery = `
//         SELECT COUNT(*) as total
//         FROM products p
//         LEFT JOIN brands b ON p.brand_id = b.id
//         WHERE
//             p.is_deleted = FALSE
//             AND p.is_approved = TRUE
//             AND (p.name LIKE ? OR b.name LIKE ?)
//     `;
//     const [countRows] = await db.query(countQuery, [searchPattern, searchPattern]);
//     const totalRecords = countRows[0].total;

//     res.status(200).json({
//         status: true,
//         data: dataWithParsedAttributes, // Send the parsed data
//         pagination: {
//             currentPage: page,
//             totalPages: Math.ceil(totalRecords / limit),
//             totalRecords: totalRecords,
//             limit: limit
//         }
//     });
//   } catch (error) {
//     console.error("Error fetching master products:", error);
//     res.status(500).json({ status: false, message: "An error occurred." });
//   }
// };

// === THIS IS THE FIXED, PRODUCTION-READY VERSION ===
exports.getAllMasterProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const search = (req.query.search || "").trim();
    const unlistedOnly = req.query.unlistedOnly === "true" || req.query.unlistedOnly === "1";
    const offset = (page - 1) * limit;
    const searchPattern = `%${search.toLowerCase()}%`;

    // --- Dynamic Filter Clauses ---
    let whereClause = `
      WHERE 
          (p.is_deleted = FALSE OR p.is_deleted IS NULL)
          AND (p.is_approved = TRUE OR p.is_approved = 1)
          AND (LOWER(p.name) LIKE ? OR LOWER(IFNULL(b.name, '')) LIKE ? OR LOWER(IFNULL(c.name, '')) LIKE ?)
    `;
    const queryParams = [searchPattern, searchPattern, searchPattern];

    if (req.query.subcategoryId) {
      whereClause += ` AND p.subcategory_id = ?`;
      queryParams.push(req.query.subcategoryId);
    }
    if (req.query.categoryId) {
      whereClause += ` AND p.category_id = ?`;
      queryParams.push(req.query.categoryId);
    }

    if (unlistedOnly) {
      let currentSellerId = null;
      if (req.user && req.user.id && req.user.role) {
        const [sellerRows] = await db.query(
          "SELECT id FROM sellers WHERE sellerable_id = ? AND sellerable_type = ? LIMIT 1",
          [req.user.id, req.user.role]
        ).catch(() => [[]]);
        if (sellerRows && sellerRows.length > 0) {
          currentSellerId = sellerRows[0].id;
        }
      }
      if (currentSellerId) {
        whereClause += ` AND NOT EXISTS (SELECT 1 FROM seller_products sp_ex WHERE sp_ex.product_id = p.id AND (sp_ex.is_active = 1 OR sp_ex.is_active = TRUE OR sp_ex.seller_id = ?))`;
        queryParams.push(currentSellerId);
      } else {
        whereClause += ` AND NOT EXISTS (SELECT 1 FROM seller_products sp_ex WHERE sp_ex.product_id = p.id AND (sp_ex.is_active = 1 OR sp_ex.is_active = TRUE))`;
      }
    }

    const dataQuery = `
      SELECT 
          p.id, 
          p.name, 
          p.description,
          p.main_image_url,
          b.name as brand_name, 
          h.gst_percentage,
          c.name as category_name,
          sc.name as subcategory_name,
          p.is_active,
          
          -- Subquery for JSON Attributes
          (
            SELECT CONCAT('[', GROUP_CONCAT(
              JSON_OBJECT(
                'attribute_name', attr.name, 
                'value', av.value
              )
            ), ']') 
            FROM product_attributes pa
            JOIN attribute_values av ON pa.attribute_value_id = av.id
            JOIN attributes attr ON av.attribute_id = attr.id
            WHERE pa.product_id = p.id
          ) as attributes,

          -- Subquery for Display Name
          CONCAT(
              p.name,
              IF(b.name IS NOT NULL AND b.name != '', CONCAT(' (Brand: ', b.name, ')'), ''),
              IFNULL(
                  (SELECT CONCAT(' (', GROUP_CONCAT(av.value SEPARATOR ', '), ')')
                   FROM product_attributes pa
                   JOIN attribute_values av ON pa.attribute_value_id = av.id
                   WHERE pa.product_id = p.id
                  ),
                  ''
              )
          ) as display_name

      FROM products p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN product_categories c ON p.category_id = c.id
      LEFT JOIN product_subcategories sc ON p.subcategory_id = sc.id
      LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
      
      ${whereClause}
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `;

    const dataParams = [...queryParams, limit, offset];
    const [rows] = await db.query(dataQuery, dataParams);

    const dataWithParsedAttributes = rows.map((product) => ({
      ...product,
      attributes: safeJsonParse(product.attributes, []),
    }));

    const countQuery = `
        SELECT COUNT(DISTINCT p.id) as total 
        FROM products p
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN product_categories c ON p.category_id = c.id
        ${whereClause}
    `;
    const [countRows] = await db.query(countQuery, queryParams);
    const totalRecords = countRows[0].total;

    res.status(200).json({
      status: true,
      data: dataWithParsedAttributes,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalRecords / limit),
        totalRecords: totalRecords,
        limit: limit,
      },
    });
  } catch (error) {
    console.error("Error fetching master products:", error);
    res.status(500).json({ status: false, message: "An error occurred." });
  }
};

// Helper to get a web-accessible relative URL from multer's absolute path
const getRelativeUrl = (file) => {
  if (!file) return null;
  const fullPath = file.path;
  const uploadsIndex = fullPath.indexOf("uploads");
  if (uploadsIndex === -1) return null;
  return "/" + fullPath.substring(uploadsIndex).replace(/\\/g, "/");
};


// ------this is with gallery array working


// --- FULL PRODUCTION-READY updateMasterProduct ---
// exports.updateMasterProduct = async (req, res) => {
//   const { id } = req.params;
//   const {
//     name,
//     description,
//     categoryId,
//     subcategoryId,
//     brandId,
//     hsnCodeId,
//     attributeValueIds,
//   } = req.body;

//   // FIX: Read files using the bracket notation to match Multer config
//   const newMainImage = req.files?.main_image?.[0];
//   const newGalleryImages = req.files?.['gallery_images[]'] || [];

//   const connection = await db.getConnection();
//   try {
//     await connection.beginTransaction();

//     // Fetch existing data for file cleanup later
//     const [existingRows] = await connection.query(
//       "SELECT main_image_url, gallery_image_urls FROM products WHERE id = ?",
//       [id],
//     );
    
//     if (existingRows.length === 0) {
//       await connection.rollback();
//       if (newMainImage) deleteFile(newMainImage.path);
//       newGalleryImages.forEach((file) => deleteFile(file.path));
//       return res.status(404).json({ status: false, message: "Product not found." });
//     }
    
//     const existingProduct = existingRows[0];
//     const fields = [];
//     const values = [];

//     // --- 1. Basic Info Update ---
//     if (name) {
//       fields.push("name = ?", "slug = ?");
//       values.push(name, slugify(name, { lower: true, strict: true }));
//     }
//     if (description !== undefined) {
//       fields.push("description = ?");
//       values.push(description);
//     }
//     if (categoryId) {
//       fields.push("category_id = ?");
//       values.push(categoryId);
//     }
//     if (subcategoryId !== undefined) {
//       fields.push("subcategory_id = ?");
//       values.push(subcategoryId || null);
//     }
//     if (brandId) {
//       fields.push("brand_id = ?");
//       values.push(brandId);
//     }
//     if (hsnCodeId) {
//       fields.push("hsn_code_id = ?");
//       values.push(hsnCodeId);
//     }

//     // --- 2. Main Image Update ---
//     if (newMainImage) {
//       fields.push("main_image_url = ?");
//       values.push(getRelativeUrl(newMainImage));
//       // deleteFile of old image happens after commit for safety
//     }

//     // --- 3. Gallery Images Update ---
//     if (newGalleryImages.length > 0) {
//       const newGalleryUrls = newGalleryImages.map(getRelativeUrl);
//       fields.push("gallery_image_urls = ?");
//       values.push(JSON.stringify(newGalleryUrls));
//     }

//     // --- 4. Attribute Logic (Crucial for Snapshotting) ---
//     // If attributes are provided, we replace the existing mappings
//     if (attributeValueIds) {
//       await connection.query("DELETE FROM product_attributes WHERE product_id = ?", [id]);
      
//       const parsedAttributeIds = typeof attributeValueIds === 'string' 
//         ? JSON.parse(attributeValueIds) 
//         : attributeValueIds;

//       if (parsedAttributeIds.length > 0) {
//         const productAttributeQuery = `INSERT INTO product_attributes (product_id, attribute_value_id) VALUES ?`;
//         const productAttributeValues = parsedAttributeIds.map((valueId) => [id, valueId]);
//         await connection.query(productAttributeQuery, [productAttributeValues]);
//       }
//     }

//     // --- 5. Execute Update Query ---
//     if (fields.length > 0) {
//       const query = `UPDATE products SET ${fields.join(", ")} WHERE id = ?`;
//       values.push(id);
//       await connection.query(query, values);
//     }

//     await connection.commit();

//     // --- 6. Post-Commit File Cleanup ---
//     if (newMainImage && existingProduct.main_image_url) {
//       deleteFile(existingProduct.main_image_url);
//     }
//     if (newGalleryImages.length > 0 && existingProduct.gallery_image_urls) {
//       const oldGallery = JSON.parse(existingProduct.gallery_image_urls || "[]");
//       oldGallery.forEach(deleteFile);
//     }

//     res.status(200).json({ status: true, message: "Product updated successfully." });

//   } catch (error) {
//     await connection.rollback();
//     // Cleanup newly uploaded files on failure
//     if (newMainImage) deleteFile(newMainImage.path);
//     newGalleryImages.forEach((file) => deleteFile(file.path));

//     console.error("Error updating master product:", error);
//     res.status(500).json({ status: false, message: error.message || "An error occurred during product update." });
//   } finally {
//     connection.release();
//   }
// };



//  New with Video 


// --- UTILITIES ---
const NewdeleteFile = (filePath) => {
    if (!filePath) return;
    const fullPath = path.join(
        process.cwd(),
        filePath.startsWith("/") ? filePath.substring(1) : filePath,
    );
    if (fs.existsSync(fullPath)) {
        fs.unlink(fullPath, (err) => {
            if (err) console.error("Error deleting file:", fullPath, err);
        });
    }
};

const NewgetRelativeUrl = (file) => {
    if (!file) return null;
    const fullPath = file.path;
    const uploadsIndex = fullPath.indexOf("uploads");
    if (uploadsIndex === -1) return null;
    return "/" + fullPath.substring(uploadsIndex).replace(/\\/g, "/");
};


// --- UPDATE MASTER PRODUCT (Supporting Image & Video Gallery) ---
exports.updateMasterProduct = async (req, res) => {
  const { id } = req.params;
  console.log(`[UPDATE MASTER PRODUCT] ID: ${id}, Body:`, req.body);
  const {
    name, description, categoryId, subcategoryId, brandId, hsnCodeId,
    attributeValueIds,
    existingGalleryUrls // List of URLs (images/videos) to keep
  } = req.body;

  const newMainImage = req.files?.main_image?.[0];
  const newGalleryMedia = req.files?.['gallery_images[]'] || req.files?.gallery_images || [];

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.query(
      "SELECT main_image_url, gallery_image_urls FROM products WHERE id = ?", [id]
    );
    if (existingRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ status: false, message: "Product not found." });
    }
    const existingProduct = existingRows[0];
    const fields = [];
    const values = [];

    // --- 1. Basic Fields ---
    if (name) {
      fields.push("name = ?", "slug = ?");
      values.push(name, slugify(name, { lower: true, strict: true }));
    }
    if (description !== undefined) { fields.push("description = ?"); values.push(description); }
    if (categoryId) { fields.push("category_id = ?"); values.push(categoryId); }
    if (subcategoryId !== undefined) { fields.push("subcategory_id = ?"); values.push(subcategoryId || null); }
    if (brandId) { fields.push("brand_id = ?"); values.push(brandId); }
    if (hsnCodeId) { fields.push("hsn_code_id = ?"); values.push(hsnCodeId); }

    // --- 2. Main Image ---
    if (newMainImage) {
      fields.push("main_image_url = ?");
      values.push(NewgetRelativeUrl(newMainImage));
      NewdeleteFile(existingProduct.main_image_url);
    }

    // --- 3. ROBUST GALLERY LOGIC (Images + Videos) ---
    let finalGallery = [];
    const currentDbGallery = safeJsonParse(existingProduct.gallery_image_urls, []);

    if (existingGalleryUrls !== undefined) {
      const keptUrls = safeJsonParse(existingGalleryUrls, []);
      const toDelete = currentDbGallery.filter(url => !keptUrls.includes(url));
      toDelete.forEach(url => NewdeleteFile(url));
      finalGallery = [...keptUrls];
    } else {
       if (newGalleryMedia.length > 0) {
           currentDbGallery.forEach(url => NewdeleteFile(url));
       } else {
           finalGallery = [...currentDbGallery];
       }
    }

    if (newGalleryMedia.length > 0) {
      const newUrls = newGalleryMedia.map(NewgetRelativeUrl).filter(Boolean);
      finalGallery = [...finalGallery, ...newUrls];
    }

    if (existingGalleryUrls !== undefined || newGalleryMedia.length > 0) {
      fields.push("gallery_image_urls = ?");
      values.push(JSON.stringify(finalGallery));
    }

    if (req.body.delivery_type !== undefined || req.body.is_universal_pincode !== undefined || req.body.is_pan_india !== undefined) {
      const isUniversal = req.body.delivery_type === 'universal' || req.body.is_universal_pincode === 1 || req.body.is_universal_pincode === '1' || req.body.is_universal_pincode === true || req.body.is_universal_pincode === 'true' || req.body.is_pan_india === '1' || req.body.is_pan_india === true ? 1 : 0;
      fields.push("is_universal_pincode = ?");
      values.push(isUniversal);
    }

    // --- 4. Attributes ---
    if (attributeValueIds) {
        await connection.query("DELETE FROM product_attributes WHERE product_id = ?", [id]);
        const parsedIds = typeof attributeValueIds === 'string' ? JSON.parse(attributeValueIds) : attributeValueIds;
        if (parsedIds.length > 0) {
            const productAttributeValues = parsedIds.map((vId) => [id, vId]);
            await connection.query(`INSERT INTO product_attributes (product_id, attribute_value_id) VALUES ?`, [productAttributeValues]);
        }
    }

    // --- 4.5. Product Variants Synchronization ---
    if (req.body.variants !== undefined || req.body.has_variants !== undefined) {
        let variantsList = req.body.variants;
        if (typeof variantsList === 'string') {
            try { variantsList = JSON.parse(variantsList); } catch (e) { variantsList = []; }
        }
        const hasVariants = req.body.has_variants === '1' || req.body.has_variants === 1 || req.body.has_variants === true || (Array.isArray(variantsList) && variantsList.length > 0);

        const [spRows] = await connection.query('SELECT id, selling_price, mrp FROM seller_products WHERE product_id = ?', [id]);
        const sellerProductIds = spRows.map(r => r.id);

        // NOTE: Do NOT auto-create a seller_products record here. 
        // Updating a Master Product catalog item should NEVER automatically create an inventory offer or go live on the app.
        if (sellerProductIds.length > 0) {
            await connection.query('ALTER TABLE seller_product_variants ADD COLUMN purchase_price DECIMAL(10,2) DEFAULT 0.00').catch(() => {});
            await connection.query('ALTER TABLE seller_product_variants ADD COLUMN is_active TINYINT(1) DEFAULT 1').catch(() => {});
            for (const spId of sellerProductIds) {
                const [existingVars] = await connection.query(
                    'SELECT id, sku, title, color, size, purchase_price, is_active FROM seller_product_variants WHERE seller_product_id = ?',
                    [spId]
                ).catch(() => [[]]);

                await connection.query('UPDATE seller_products SET has_variants = ? WHERE id = ?', [hasVariants ? 1 : 0, spId]).catch(() => {});
                await connection.query('DELETE FROM seller_product_variants WHERE seller_product_id = ?', [spId]);
                if (hasVariants && Array.isArray(variantsList) && variantsList.length > 0) {
                    const variantValues = variantsList.map(v => {
                        const vImg = v.variant_image_url || v.image_url || '';
                        let vImgs = v.variant_image_urls || [];
                        if (typeof vImgs === 'string') {
                            try { vImgs = JSON.parse(vImgs); } catch (e) { vImgs = [vImgs]; }
                        }
                        const vTitle = v.title || `${v.size || ''} ${v.color || ''}`.trim() || 'Variant';
                        const matchedOld = (existingVars || []).find(ev =>
                            (v.id && ev.id === v.id) ||
                            (v.sku && ev.sku && ev.sku === v.sku) ||
                            (ev.title === vTitle && (ev.color || null) === (v.color || null) && (ev.size || null) === (v.size || null))
                        );
                        const vPurchasePrice = v.purchase_price !== undefined && v.purchase_price !== null && v.purchase_price !== ''
                            ? parseFloat(v.purchase_price)
                            : parseFloat(matchedOld?.purchase_price || 0);
                        const vActive = v.is_active !== undefined
                            ? ((v.is_active === 0 || v.is_active === false || v.is_active === '0' || v.is_active === 'false') ? 0 : 1)
                            : (matchedOld?.is_active !== undefined ? matchedOld.is_active : 1);

                        return [
                            spId,
                            id,
                            vTitle,
                            v.color || null,
                            v.size || null,
                            v.sku || null,
                            parseFloat(v.price || v.selling_price || 0),
                            parseFloat(v.mrp || 0),
                            vPurchasePrice,
                            parseInt(v.quantity || v.stock_quantity || 10, 10),
                            vImg,
                            JSON.stringify(vImgs),
                            vActive
                        ];
                    });
                    await connection.query(
                        'INSERT INTO seller_product_variants (seller_product_id, product_id, title, color, size, sku, price, mrp, purchase_price, stock_quantity, variant_image_url, variant_image_urls, is_active) VALUES ?',
                        [variantValues]
                    );
                }
            }
        }
    }

    // --- 5. Execute ---
    if (fields.length > 0) {
      const query = `UPDATE products SET ${fields.join(", ")} WHERE id = ?`;
      values.push(id);
      await connection.query(query, values);
    }

    await connection.commit();
    invalidateHomeCache();
    res.status(200).json({ status: true, message: "Product updated successfully." });

  } catch (error) {
    await connection.rollback();
    if (newMainImage) NewdeleteFile(newMainImage.path);
    newGalleryMedia.forEach((f) => NewdeleteFile(f.path));
    res.status(500).json({ status: false, message: error.message });
  } finally {
    connection.release();
  }
};




// --- Your existing `getAllMasterProducts` function ---
// exports.getAllMasterProducts = async (req, res) => {
//     try {
//         const page = parseInt(req.query.page, 10) || 1;
//         const limit = parseInt(req.query.limit, 10) || 10;
//         const search = req.query.search || '';
//         const offset = (page - 1) * limit;
//         const searchPattern = `%${search}%`;

//         const dataQuery = `
//             SELECT p.id, p.name, p.main_image_url, p.is_active, b.name as brand_name, c.name as category_name, sc.name as subcategory_name
//             FROM products p
//             LEFT JOIN brands b ON p.brand_id = b.id
//             LEFT JOIN product_categories c ON p.category_id = c.id
//             LEFT JOIN product_subcategories sc ON p.subcategory_id = sc.id
//             WHERE p.is_deleted = FALSE AND (p.name LIKE ? OR b.name LIKE ?)
//             ORDER BY p.created_at DESC
//             LIMIT ? OFFSET ?
//         `;
//         const [rows] = await db.query(dataQuery, [searchPattern, searchPattern, limit, offset]);

//         const countQuery = `SELECT COUNT(*) as total FROM products p LEFT JOIN brands b ON p.brand_id = b.id WHERE p.is_deleted = FALSE AND (p.name LIKE ? OR b.name LIKE ?)`;
//         const [countRows] = await db.query(countQuery, [searchPattern, searchPattern]);
//         const totalRecords = countRows[0].total;

//         res.status(200).json({
//             status: true,
//             data: rows,
//             pagination: {
//                 currentPage: page, totalPages: Math.ceil(totalRecords / limit), totalRecords: totalRecords, limit: limit
//             }
//         });
//     } catch (error) {
//         console.error("Error fetching master products:", error);
//         res.status(500).json({ status: false, message: "An error occurred." });
//     }
// };

// --- NEW: `getMasterProductById` function ---
exports.getMasterProductById = async (req, res) => {
  const { id } = req.params;
  try {
    // Fetch main product details
    const productSql = `
            SELECT p.*, b.name as brand_name, c.name as category_name, sc.name as subcategory_name
            FROM products p
            LEFT JOIN brands b ON p.brand_id = b.id
            LEFT JOIN product_categories c ON p.category_id = c.id
            LEFT JOIN product_subcategories sc ON p.subcategory_id = sc.id
            WHERE p.id = ? AND p.is_deleted = FALSE
        `;
    const [productRows] = await db.query(productSql, [id]);

    if (productRows.length === 0) {
      return res
        .status(404)
        .json({ status: false, message: "Product not found." });
    }
    const product = productRows[0];

    // Helper for safe JSON parsing
    const safeParse = (val, fallback) => {
      if (!val) return fallback;
      if (Array.isArray(val)) return val;
      if (typeof val === 'object') return val;
      try { return JSON.parse(val); } catch (e) { return fallback; }
    };

    // Parse gallery URLs string into a proper array
    product.gallery_image_urls = safeParse(product.gallery_image_urls, []);

    // Fetch associated attributes for the product
    const attributesSql = `
            SELECT pa.attribute_value_id, 
                   av.attribute_id,
                   av.value as attribute_value,
                   TRIM(a.name) as attribute_name
            FROM product_attributes pa
            JOIN attribute_values av ON pa.attribute_value_id = av.id
            JOIN attributes a ON av.attribute_id = a.id
            WHERE pa.product_id = ?
        `;
    const [attributes] = await db.query(attributesSql, [id]);
    product.attributes = attributes;

    // Fetch associated variants for the product
    try {
      const [variants] = await db.query(
        `SELECT id, title, color, size, sku, price, mrp, stock_quantity as quantity, variant_image_url, variant_image_urls
         FROM seller_product_variants
         WHERE product_id = ?`,
        [id]
      );
      product.variants = (variants || []).map(v => ({
        ...v,
        variant_image_urls: safeParse(v.variant_image_urls, [])
      }));
    } catch (varErr) {
      product.variants = [];
    }

    // Fetch associated pincodes
    try {
      const [pincodes] = await db.query(
        `SELECT DISTINCT spp.pincode
         FROM seller_product_pincodes spp
         JOIN seller_products sp ON spp.seller_product_id = sp.id
         WHERE sp.product_id = ?`,
        [id]
      );
      product.pincodes = (pincodes || []).map(pin => pin.pincode);
    } catch (pinErr) {
      product.pincodes = [];
    }

    res.status(200).json({ status: true, data: product });
  } catch (error) {
    console.error("Error fetching product details:", error);
    res
      .status(500)
      .json({ status: false, message: "Failed to fetch product details." });
  }
};

exports.getTrendingSearches = async (req, res) => {
  try {
    // --- THIS IS THE FIX ---
    // We are now ordering by the category's ID in descending order, which is a
    // good way to show the newest categories as "trending".
    // If you have a 'display_order' column, that would be even better to use.
    const [trending] = await db.query(
      `SELECT name FROM product_categories WHERE is_active = TRUE AND is_deleted = FALSE ORDER BY id DESC LIMIT 8`,
    );

    // This part remains the same
    const trendingTerms = trending.map((t) => t.name);

    res.status(200).json({ status: true, data: trendingTerms });
  } catch (error) {
    console.error("Error fetching trending searches:", error);
    res
      .status(500)
      .json({ status: false, message: "Could not fetch trending searches." });
  }
};

// ==========================================================
// === THE NEW, PRODUCTION-READY SEARCH FUNCTION          === old before server
// ==========================================================
// exports.searchProducts = async (req, res) => {
//     try {

//         console.log("call hua ree search")

//         // --- 1. Get all possible parameters from the frontend ---
//         const { query, categoryId, brandId, sortBy, page = 1, limit = 20 } = req.query;
//         const pincode = req.query.pincode; // Assume pincode might also be a filter

//         if (!query && !categoryId && !brandId) {
//             return res.status(400).json({ status: false, message: "A search query or filter is required." });
//         }

//         // --- 2. Dynamically build the SQL query ---
//         let whereClauses = ['sp.is_active = TRUE'];
//         let queryParams = [];

//         // Handle the text search query
//         if (query) {
//             const searchTerms = query.split(' ').filter(term => term); // Split by space and remove empty strings
//             const searchConditions = searchTerms.map(term => {
//                 queryParams.push(`%${term}%`, `%${term}%`, `%${term}%`);
//                 return "(p.name LIKE ? OR p.description LIKE ? OR b.name LIKE ?)";
//             }).join(' AND ');
//             whereClauses.push(`(${searchConditions})`);
//         }

//         // Handle filters
//         if (categoryId) {
//             whereClauses.push('p.category_id = ?');
//             queryParams.push(categoryId);
//         }
//         if (brandId) {
//             whereClauses.push('p.brand_id = ?');
//             queryParams.push(brandId);
//         }
//         if (pincode) {
//             // Ensure we only show products available in the user's pincode
//             whereClauses.push('spp.id IS NOT NULL');
//         }

//         const whereString = `WHERE ${whereClauses.join(' AND ')}`;

//         // --- 3. Handle Sorting ---
//         let orderByClause = 'ORDER BY p.popularity DESC'; // Default sort
//         switch (sortBy) {
//             case 'price_asc':
//                 orderByClause = 'ORDER BY sp.selling_price ASC';
//                 break;
//             case 'price_desc':
//                 orderByClause = 'ORDER BY sp.selling_price DESC';
//                 break;
//             // Add more cases for 'rating', 'discount', etc. if needed
//         }

//         // --- 4. Handle Pagination ---
//         const pageNum = parseInt(page, 10);
//         const limitNum = parseInt(limit, 10);
//         const offset = (pageNum - 1) * limitNum;

//         // --- 5. Create the FINAL queries ---
//         const baseSelectAndJoins = `
//             FROM seller_products sp
//             JOIN products p ON sp.product_id = p.id
//             LEFT JOIN brands b ON p.brand_id = b.id
//             LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
//             ${pincode ? `JOIN seller_product_pincodes spp ON sp.id = spp.seller_product_id AND spp.pincode = ?` : ''}
//         `;
//         // Add pincode to params if it exists
//         if (pincode) queryParams.unshift(pincode);

//         // Query to get the total count for pagination
//         const countQuery = `SELECT COUNT(DISTINCT p.id) as total ${baseSelectAndJoins} ${whereString}`;
//         const [countRows] = await db.query(countQuery, queryParams);
//         const totalProducts = countRows[0].total;

//         // Query to get the actual product data
//         const dataQuery = `
//             SELECT DISTINCT
//                 p.id as product_id, p.name, p.main_image_url, p.description, p.gallery_image_urls,
//                 b.name as brand_name,
//                 sp.id as offer_id, sp.selling_price, sp.mrp, sp.minimum_order_quantity
//             ${baseSelectAndJoins} ${whereString} ${orderByClause} LIMIT ? OFFSET ?
//         `;
//         const [products] = await db.query(dataQuery, [...queryParams, limitNum, offset]);

//         console.log("[products]-->",[products])

//         // --- 6. Send the structured response ---
//         res.status(200).json({
//             status: true,
//             data: {
//                 products,
//                 pagination: {
//                     total: totalProducts,
//                     page: pageNum,
//                     limit: limitNum,
//                     totalPages: Math.ceil(totalProducts / limitNum)
//                 }
//             }
//         });

//     } catch (error) {
//         console.error("Error in searchProducts:", error);
//         res.status(500).json({ status: false, message: "An internal server error occurred during search." });
//     }
// };

// ==========================================================
// === THE FIXED, PRODUCTION-READY SEARCH FUNCTION        ===
// ==========================================================
// exports.searchProducts = async (req, res) => {
//     try {

//         console.log("call hua ree search")

//         // --- 1. Get all possible parameters from the frontend ---
//         const { query, categoryId, brandId, sortBy, page = 1, limit = 20 } = req.query;
//         const pincode = req.query.pincode;

//         if (!query && !categoryId && !brandId) {
//             return res.status(400).json({ status: false, message: "A search query or filter is required." });
//         }

//         // --- 2. Dynamically build the SQL query ---
//         let whereClauses = ['sp.is_active = TRUE'];
//         let queryParams = [];

//         // Handle the text search query
//         if (query) {
//             const searchTerms = query.split(' ').filter(term => term);
//             const searchConditions = searchTerms.map(term => {
//                 queryParams.push(`%${term}%`, `%${term}%`, `%${term}%`);
//                 return "(p.name LIKE ? OR p.description LIKE ? OR b.name LIKE ?)";
//             }).join(' AND ');
//             whereClauses.push(`(${searchConditions})`);
//         }

//         // Handle filters
//         if (categoryId) {
//             whereClauses.push('p.category_id = ?');
//             queryParams.push(categoryId);
//         }
//         if (brandId) {
//             whereClauses.push('p.brand_id = ?');
//             queryParams.push(brandId);
//         }
//         if (pincode) {
//             whereClauses.push('spp.id IS NOT NULL');
//         }

//         const whereString = `WHERE ${whereClauses.join(' AND ')}`;

//         // --- 3. Handle Sorting ---
//         let orderByClause = 'ORDER BY p.popularity DESC'; // Default sort
//         switch (sortBy) {
//             case 'price_asc':
//                 orderByClause = 'ORDER BY sp.selling_price ASC';
//                 break;
//             case 'price_desc':
//                 orderByClause = 'ORDER BY sp.selling_price DESC';
//                 break;
//         }

//         // --- 4. Handle Pagination ---
//         const pageNum = parseInt(page, 10);
//         const limitNum = parseInt(limit, 10);
//         const offset = (pageNum - 1) * limitNum;

//         // --- 5. Create the FINAL queries ---
//         // Note: We handle the parameter order carefully here.
//         // If pincode exists, it goes into the JOIN, which is technically before the WHERE clauses in execution context,
//         // but typically parameter binding order follows the string order.

//         const baseSelectAndJoins = `
//             FROM seller_products sp
//             JOIN products p ON sp.product_id = p.id
//             LEFT JOIN brands b ON p.brand_id = b.id
//             LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
//             ${pincode ? `JOIN seller_product_pincodes spp ON sp.id = spp.seller_product_id AND spp.pincode = ?` : ''}
//         `;

//         // IMPORTANT: The '?' for pincode is inside the JOIN, which comes BEFORE the WHERE clause.
//         // So we must add pincode to the START of the array.
//         if (pincode) queryParams.unshift(pincode);

//         // Query to get the total count for pagination
//         const countQuery = `SELECT COUNT(DISTINCT p.id) as total ${baseSelectAndJoins} ${whereString}`;
//         const [countRows] = await db.query(countQuery, queryParams);
//         const totalProducts = countRows[0].total;

//         // Query to get the actual product data
//         // ✅ FIX: Added 'p.popularity' to the SELECT list
//         const dataQuery = `
//             SELECT DISTINCT
//                 p.id as product_id,
//                 p.name,
//                 p.main_image_url,
//                 p.description,
//                 p.gallery_image_urls,
//                 b.name as brand_name,
//                 sp.id as offer_id,
//                 sp.selling_price,
//                 sp.mrp,
//                 sp.minimum_order_quantity,
//                 p.popularity -- ✅ REQUIRED FOR ORDER BY
//             ${baseSelectAndJoins} ${whereString} ${orderByClause} LIMIT ? OFFSET ?
//         `;

//         // Execute the search
//         const [products] = await db.query(dataQuery, [...queryParams, limitNum, offset]);

//         // --- 6. Send the structured response ---
//         res.status(200).json({
//             status: true,
//             data: {
//                 products,
//                 pagination: {
//                     total: totalProducts,
//                     page: pageNum,
//                     limit: limitNum,
//                     totalPages: Math.ceil(totalProducts / limitNum)
//                 }
//             }
//         });

//     } catch (error) {
//         console.error("Error in searchProducts:", error);
//         res.status(500).json({ status: false, message: "An internal server error occurred during search." });
//     }
// };

const STOP_WORDS = new Set([
  '&', 'and', 'or', 'the', 'in', 'on', 'at', 'to', 'for', 'of', 'a', 'an', 'is', 'by', 'with', 'from', 'all', 'me', 'ko', 'ka', 'ke', 'ki'
]);

// Common spelling variations and synonyms (Hinglish + English eCommerce)
const SYNONYM_MAP = {
  'biscute': ['biscuit', 'biscut'],
  'biscut': ['biscuit', 'biscute'],
  'biscit': ['biscuit', 'biscut'],
  'biskit': ['biscuit', 'biscut'],
  'biskut': ['biscuit', 'biscut'],
  'biscuit': ['biscut', 'biscute'],
  'biscuits': ['biscuit', 'biscut'],
  'namkin': ['namkeen'],
  'namkeen': ['namkin'],
  'numkeen': ['namkeen', 'namkin'],
  'choclate': ['chocolate', 'choclet'],
  'choclet': ['chocolate', 'choclate'],
  'chocolate': ['choclate', 'choclet'],
  'chocolates': ['chocolate', 'choclate'],
  'noddle': ['noodles', 'noodle', 'maggi'],
  'noddles': ['noodles', 'noodle', 'maggi'],
  'nudles': ['noodles', 'noodle', 'maggi'],
  'noodle': ['noodles', 'maggi'],
  'noodles': ['noodle', 'maggi'],
  'magi': ['maggi'],
  'maggie': ['maggi'],
  'chips': ['chip', 'wafers'],
  'chip': ['chips', 'wafers'],
  'sabun': ['soap', 'soaps'],
  'soap': ['sabun', 'soaps'],
  'soaps': ['soap', 'sabun'],
  'pest': ['paste', 'toothpaste'],
  'paste': ['pest', 'toothpaste'],
  'toothpaste': ['paste', 'pest'],
  'tel': ['oil'],
  'oil': ['tel'],
  'oils': ['oil', 'tel'],
  'chawal': ['rice'],
  'rice': ['chawal'],
  'chini': ['sugar'],
  'cheeni': ['sugar', 'chini'],
  'sugar': ['chini', 'cheeni'],
  'atta': ['flour', 'attah'],
  'attah': ['atta', 'flour'],
  'dal': ['daal', 'pulses'],
  'daal': ['dal', 'pulses'],
  'ghee': ['ghi'],
  'ghi': ['ghee'],
  'masala': ['masalla', 'spices'],
  'masalla': ['masala'],
  'shampoo': ['shampu'],
  'shampu': ['shampoo'],
  'kurti': ['kurtis', 'kurta'],
  'kurtis': ['kurti', 'kurta'],
  'kurta': ['kurti', 'kurtas'],
  'shirt': ['shirts'],
  'shirts': ['shirt'],
  'tshirt': ['t-shirt', 'tee'],
  't-shirt': ['tshirt', 'tee'],
  'jeans': ['jean'],
  'saree': ['sari'],
  'sari': ['saree'],
  'shoe': ['shoes', 'sneakers'],
  'shoes': ['shoe'],
  'sneakers': ['shoe', 'shoes'],
  'watch': ['watches'],
  'watches': ['watch'],
  'cream': ['creme'],
  'creme': ['cream'],
  'powder': ['poudar'],
  'poudar': ['powder'],
  'colget': ['colgate'],
  'colgate': ['colget'],
  'parle': ['parleg'],
  'parleg': ['parle'],
  'dettol': ['detol'],
  'detol': ['dettol'],
  'lux': ['luks']
};

/**
 * Reduce plurals / suffixes to singular root
 */
const stemWord = (word) => {
  if (!word || word.length <= 3) return word;
  let s = word.toLowerCase();
  if (s.endsWith('ies') && s.length > 4) {
    return s.slice(0, -3) + 'y';
  }
  if (s.endsWith('es') && s.length > 4) {
    return s.slice(0, -2);
  }
  if (s.endsWith('s') && !s.endsWith('ss') && s.length > 3) {
    return s.slice(0, -1);
  }
  if (s.endsWith('e') && s.length > 5) {
    return s.slice(0, -1);
  }
  return s;
};

/**
 * Extract tokens, synonyms, stems, and search phrases like Amazon/Flipkart
 */
const parseSearchQuery = (rawQuery) => {
  if (!rawQuery || typeof rawQuery !== 'string') {
    return {
      raw: '',
      clean: '',
      words: [],
      allTokens: [],
      variations: []
    };
  }

  const clean = rawQuery.toLowerCase().trim().replace(/['"`',!?;:()[\]{}<>@#$%^*+=~\\/]/g, ' ');
  const rawWords = clean.split(/\s+/).filter(w => w.length > 0 && !STOP_WORDS.has(w));

  const allTokens = new Set();
  const variations = new Set();

  if (clean.length > 0) {
    allTokens.add(clean);
  }

  for (const w of rawWords) {
    allTokens.add(w);
    const stemmed = stemWord(w);
    if (stemmed && stemmed !== w) {
      allTokens.add(stemmed);
      variations.add(stemmed);
    }

    if (SYNONYM_MAP[w]) {
      for (const syn of SYNONYM_MAP[w]) {
        allTokens.add(syn);
        variations.add(syn);
      }
    }
    if (stemmed && SYNONYM_MAP[stemmed]) {
      for (const syn of SYNONYM_MAP[stemmed]) {
        allTokens.add(syn);
        variations.add(syn);
      }
    }

    if (w.length >= 5) {
      allTokens.add(w.substring(0, w.length - 1));
    }
  }

  const normalizedWords = rawWords.map(w => {
    if (SYNONYM_MAP[w] && SYNONYM_MAP[w][0]) return SYNONYM_MAP[w][0];
    return stemWord(w);
  });
  const normalizedPhrase = normalizedWords.join(' ');
  if (normalizedPhrase && normalizedPhrase !== clean) {
    allTokens.add(normalizedPhrase);
    variations.add(normalizedPhrase);
  }

  return {
    raw: rawQuery,
    clean,
    words: rawWords.length > 0 ? rawWords : [clean],
    allTokens: Array.from(allTokens).filter(t => t.length > 1),
    variations: Array.from(variations).filter(v => v.length > 1)
  };
};

const extractSearchStems = (text) => {
  const parsed = parseSearchQuery(text);
  return parsed.allTokens.length > 0 ? parsed.allTokens : [text.toLowerCase().trim()];
};

exports.searchProducts = async (req, res) => {
  try {
    const {
      query,
      categoryId,
      brandId,
      sortBy,
      page = 1,
      limit = 40,
      pincode,
    } = req.query;

    console.log(`\n=================== [SEARCH DEBUG REQ] ===================`);
    console.log(`[SEARCH REQ PARAMS] query="${query}", pincode="${pincode}", categoryId="${categoryId}", brandId="${brandId}", sortBy="${sortBy}", page=${page}`);

    if (!query && !categoryId && !brandId) {
      console.log(`[SEARCH WARN] No query, categoryId or brandId provided.`);
      return res
        .status(400)
        .json({
          status: false,
          message: "A search query or filter is required.",
        });
    }

    const [adminRow] = await db.query(
      `SELECT bv_generation_percentage FROM admin_settings LIMIT 1`
    ).catch(() => [[{ bv_generation_percentage: 80 }]]);
    const bvGenerationPct = (adminRow && adminRow[0] && adminRow[0].bv_generation_percentage) ? parseFloat(adminRow[0].bv_generation_percentage) : 80;

    // --- Category / Subcategory Detection (Soft resolution for query ranking boost) ---
    let explicitCategoryId = categoryId || null;
    let queryMatchedCategoryId = null;
    let queryMatchedSubcategoryId = null;

    if (query && query.trim().length > 0) {
      const trimmedQuery = query.trim().toLowerCase();
      const [catMatch] = await db.query(
        "SELECT id FROM product_categories WHERE LOWER(TRIM(name)) = ? AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1",
        [trimmedQuery]
      ).catch(() => [[]]);

      if (catMatch && catMatch.length > 0) {
        queryMatchedCategoryId = catMatch[0].id;
        console.log(`[SEARCH] Query "${query}" matched category ID: ${queryMatchedCategoryId}`);
      } else {
        const [subCatMatch] = await db.query(
          "SELECT id, category_id FROM product_subcategories WHERE LOWER(TRIM(name)) = ? AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1",
          [trimmedQuery]
        ).catch(() => [[]]);
        if (subCatMatch && subCatMatch.length > 0) {
          queryMatchedSubcategoryId = subCatMatch[0].id;
          console.log(`[SEARCH] Query "${query}" matched subcategory ID: ${queryMatchedSubcategoryId}`);
        }
      }
    }

    // --- 2. Build WHERE Clauses ---
    let whereClauses = [
      "(p.is_deleted = 0 OR p.is_deleted IS NULL)",
      "(p.is_active = 1 OR p.is_active = TRUE)",
      "(sp.is_active = 1 OR sp.is_active = TRUE)",
      "sp.selling_price > 0",
      // Include products with standalone quantity OR variant stock
      "(sp.quantity > 0 OR sp.has_variants = 1 OR EXISTS (SELECT 1 FROM seller_product_variants spv WHERE spv.seller_product_id = sp.id AND spv.stock_quantity > 0))"
    ];
    let queryParams = [];

    // If categoryId was explicitly requested via category filter screen
    if (explicitCategoryId) {
      whereClauses.push("p.category_id = ?");
      queryParams.push(explicitCategoryId);
    }

    if (brandId) {
      whereClauses.push("p.brand_id = ?");
      queryParams.push(brandId);
    }

    // Parse search query into tokens, synonyms, stems
    const parsed = parseSearchQuery(query);
    if (query && query.trim().length > 0 && parsed.allTokens.length > 0) {
      const searchConditions = parsed.allTokens.map((token) => {
        const pat = `%${token.toLowerCase()}%`;
        queryParams.push(pat, pat, pat, pat, pat, pat, pat, pat);
        return `(
          LOWER(p.name) LIKE ? 
          OR LOWER(p.description) LIKE ? 
          OR LOWER(b.name) LIKE ? 
          OR LOWER(c.name) LIKE ? 
          OR LOWER(sc.name) LIKE ?
          OR LOWER(sp.sku) LIKE ?
          OR EXISTS (SELECT 1 FROM seller_product_variants spv_s WHERE spv_s.seller_product_id = sp.id AND (LOWER(spv_s.title) LIKE ? OR LOWER(spv_s.sku) LIKE ?))
        )`;
      });

      // Also add Soundex match for phonetic typo tolerance on primary words
      for (const w of parsed.words) {
        if (w.length >= 4) {
          searchConditions.push(`(SOUNDEX(p.name) = SOUNDEX(?) OR SOUNDEX(b.name) = SOUNDEX(?))`);
          queryParams.push(w, w);
        }
      }

      // If query matches a category, also include products from that category
      if (queryMatchedCategoryId) {
        searchConditions.push("p.category_id = ?");
        queryParams.push(queryMatchedCategoryId);
      } else if (queryMatchedSubcategoryId) {
        searchConditions.push("p.subcategory_id = ?");
        queryParams.push(queryMatchedSubcategoryId);
      }

      whereClauses.push(`(${searchConditions.join(" OR ")})`);
    }

    const isPincodeProvided = pincode && pincode !== 'ALL' && pincode !== 'null' && pincode !== 'undefined' && pincode !== '';
    console.log(`[SEARCH DEBUG PINCODE MODE] isPincodeProvided=${isPincodeProvided}, pincodeValue="${pincode}"`);

    if (isPincodeProvided) {
      // MODE 1: Specific Pincode Mode (e.g. 828207)
      // Show local offers specifically assigned to 828207 AND universal Pan-India offers
      whereClauses.push(`(
        EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = ?)
        OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = 'ALL')
        OR p.is_universal_pincode = 1
        OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id)
      )`);
      queryParams.push(pincode);
    } else {
      // MODE 2: Pan-India Mode (ALL India)
      // Allow products that deliver Pan-India ('ALL', universal, or no restrictive pincodes)
      whereClauses.push(`(
        EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = 'ALL')
        OR p.is_universal_pincode = 1
        OR p.is_universal_pincode IS NULL
        OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id)
        OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode != 'ALL')
      )`);
    }

    const whereString = `WHERE ${whereClauses.join(" AND ")}`;

    // --- 3. Handle Sorting & Flipkart/Amazon Relevance Engine ---
    let sortParts = [];
    const dataQueryParams = [...queryParams];
    let isExplicitSort = false;

    switch (sortBy) {
      case "price_asc":
        sortParts.push("sp.selling_price ASC");
        isExplicitSort = true;
        break;
      case "price_desc":
        sortParts.push("sp.selling_price DESC");
        isExplicitSort = true;
        break;
      case "rating":
      case "ratings":
        sortParts.push("IFNULL(sp.avg_rating, IFNULL(p.avg_rating, 0)) DESC, IFNULL(sp.total_reviews, IFNULL(p.total_reviews, 0)) DESC, sp.selling_price ASC");
        isExplicitSort = true;
        break;
      case "discount":
        sortParts.push("IFNULL(ROUND(((sp.mrp - sp.selling_price) / NULLIF(sp.mrp, 0)) * 100), 0) DESC, sp.selling_price ASC");
        isExplicitSort = true;
        break;
      default:
        isExplicitSort = false;
        break;
    }

    if (!isExplicitSort && query && query.trim().length > 0) {
      const clean = parsed.clean;
      const words = parsed.words;
      const allTokens = parsed.allTokens;
      const scoreClauses = [];

      // 1. Exact Name Match (Full Clean Query) -> +1500 points
      scoreClauses.push(`(CASE WHEN LOWER(p.name) = ? THEN 1500 ELSE 0 END)`);
      dataQueryParams.push(clean);

      // 2. Exact Name Match (Normalized Phrase if different) -> +1400 points
      if (parsed.variations.length > 0 && parsed.variations[parsed.variations.length - 1].includes(' ')) {
        const normPhrase = parsed.variations[parsed.variations.length - 1];
        scoreClauses.push(`(CASE WHEN LOWER(p.name) = ? THEN 1400 ELSE 0 END)`);
        dataQueryParams.push(normPhrase);
      }

      // 3. Name Starts With Full Query -> +800 points
      scoreClauses.push(`(CASE WHEN LOWER(p.name) LIKE ? THEN 800 ELSE 0 END)`);
      dataQueryParams.push(`${clean}%`);

      // 4. Name Contains Full Query -> +500 points
      scoreClauses.push(`(CASE WHEN LOWER(p.name) LIKE ? THEN 500 ELSE 0 END)`);
      dataQueryParams.push(`%${clean}%`);

      // 5. Normalized phrase in name -> +450 points
      for (const v of parsed.variations) {
        if (v.includes(' ')) {
          scoreClauses.push(`(CASE WHEN LOWER(p.name) LIKE ? THEN 450 ELSE 0 END)`);
          dataQueryParams.push(`%${v}%`);
        }
      }

      // 6. ALL original query words match in Name (HUGE BOOST: +600 points)
      if (words.length > 1) {
        const allInTitleChecks = words.map(() => `LOWER(p.name) LIKE ?`).join(" AND ");
        scoreClauses.push(`(CASE WHEN (${allInTitleChecks}) THEN 600 ELSE 0 END)`);
        for (const w of words) {
          dataQueryParams.push(`%${w}%`);
        }

        // Check all words or their stems/synonyms match in title (+500 points)
        const allStemsInTitle = words.map(w => {
          const syns = SYNONYM_MAP[w] || [];
          const stem = stemWord(w);
          const variants = Array.from(new Set([w, stem, ...syns]));
          return `(${variants.map(() => `LOWER(p.name) LIKE ?`).join(" OR ")})`;
        }).join(" AND ");
        
        scoreClauses.push(`(CASE WHEN (${allStemsInTitle}) THEN 500 ELSE 0 END)`);
        for (const w of words) {
          const syns = SYNONYM_MAP[w] || [];
          const stem = stemWord(w);
          const variants = Array.from(new Set([w, stem, ...syns]));
          for (const v of variants) {
            dataQueryParams.push(`%${v}%`);
          }
        }
      }

      // 7. Per-token Title Match (+120 points per matching token/word in title)
      for (const token of allTokens.slice(0, 8)) {
        scoreClauses.push(`(CASE WHEN LOWER(p.name) LIKE ? THEN 120 ELSE 0 END)`);
        dataQueryParams.push(`%${token}%`);

        // Word boundary match bonus (+60)
        scoreClauses.push(`(CASE WHEN LOWER(p.name) LIKE ? OR LOWER(p.name) LIKE ? THEN 60 ELSE 0 END)`);
        dataQueryParams.push(`${token}%`, `% ${token}%`);
      }

      // 8. Brand Name Match (+150 points)
      for (const w of words) {
        scoreClauses.push(`(CASE WHEN LOWER(b.name) LIKE ? THEN 150 ELSE 0 END)`);
        dataQueryParams.push(`%${w}%`);
      }

      // 9. Category / Subcategory Match (+80 points)
      for (const w of words) {
        scoreClauses.push(`(CASE WHEN LOWER(c.name) LIKE ? OR LOWER(sc.name) LIKE ? THEN 80 ELSE 0 END)`);
        dataQueryParams.push(`%${w}%`, `%${w}%`);
      }

      // 10. Query matched category bonus (+300 points)
      if (queryMatchedCategoryId) {
        scoreClauses.push(`(CASE WHEN p.category_id = ? THEN 300 ELSE 0 END)`);
        dataQueryParams.push(queryMatchedCategoryId);
      } else if (queryMatchedSubcategoryId) {
        scoreClauses.push(`(CASE WHEN p.subcategory_id = ? THEN 300 ELSE 0 END)`);
        dataQueryParams.push(queryMatchedSubcategoryId);
      }

      // 11. Description Match (+25 points)
      for (const w of words) {
        scoreClauses.push(`(CASE WHEN LOWER(p.description) LIKE ? THEN 25 ELSE 0 END)`);
        dataQueryParams.push(`%${w}%`);
      }

      // 12. In-Stock Availability Bonus (+100 points)
      scoreClauses.push(`(CASE WHEN (sp.quantity > 0 OR sp.has_variants = 1 OR EXISTS(SELECT 1 FROM seller_product_variants spv_st WHERE spv_st.seller_product_id = sp.id AND spv_st.stock_quantity > 0)) THEN 100 ELSE 0 END)`);

      // 13. Local Pincode Serviceability Bonus (+150 points)
      if (isPincodeProvided) {
        scoreClauses.push(`(CASE WHEN EXISTS (SELECT 1 FROM seller_product_pincodes spp_sort WHERE spp_sort.seller_product_id = sp.id AND spp_sort.pincode = ?) THEN 150 ELSE 0 END)`);
        dataQueryParams.push(pincode);
      }

      const relevanceFormula = `(${scoreClauses.join(" + ")})`;
      sortParts.push(`${relevanceFormula} DESC`);
      sortParts.push("p.popularity DESC");
      sortParts.push("IFNULL(sp.avg_rating, IFNULL(p.avg_rating, 0)) DESC");
      sortParts.push("sp.id DESC");
    } else if (!isExplicitSort) {
      if (isPincodeProvided) {
        sortParts.push(`(
          CASE 
            WHEN EXISTS (SELECT 1 FROM seller_product_pincodes spp_sort WHERE spp_sort.seller_product_id = sp.id AND spp_sort.pincode = ?) THEN 1
            ELSE 2
          END
        )`);
        dataQueryParams.push(pincode);
      }
      sortParts.push("p.popularity DESC, sp.id DESC");
    }

    const orderByClause = `ORDER BY ${sortParts.join(", ")}`;

    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 20;
    const offset = (pageNum - 1) * limitNum;

    console.log(`[SEARCH DEBUG WHERE] ${whereString}`);
    console.log(`[SEARCH DEBUG PARAMS]`, queryParams);

    // --- 4. Final Data Query with BV Calculation & Attribute Subquery ---
    const baseSelectAndJoins = `
            FROM seller_products sp
            LEFT JOIN sellers s ON sp.seller_id = s.id
            LEFT JOIN merchants m ON s.sellerable_id = m.id AND s.sellerable_type = 'Merchant'
            JOIN products p ON sp.product_id = p.id
            LEFT JOIN product_categories c ON p.category_id = c.id
            LEFT JOIN product_subcategories sc ON p.subcategory_id = sc.id
            LEFT JOIN brands b ON p.brand_id = b.id
            LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
        `;

    // Actual Data SQL
    const dataQuery = `
            SELECT
                p.id as product_id, 
                p.name, 
                p.main_image_url, 
                p.description, 
                p.gallery_image_urls,
                b.name as brand_name, 
                c.name as category_name,
                sc.name as subcategory_name,
                sp.id as offer_id, 
                sp.selling_price, 
                sp.mrp, 
                sp.minimum_order_quantity,
                sp.quantity as stock_quantity,
                sp.has_variants,
                p.popularity,
                IFNULL(sp.avg_rating, IFNULL(p.avg_rating, 0)) as avg_rating,
                IFNULL(sp.total_reviews, IFNULL(p.total_reviews, 0)) as total_reviews,
                IFNULL(ROUND(((sp.mrp - sp.selling_price) / NULLIF(sp.mrp, 0)) * 100), 0) as discount_percentage,
                COALESCE(m.business_name, s.display_name, 'Earn24 Official') as seller_name,
                sp.warranty_type, sp.warranty_months, sp.warranty_covered_by, sp.warranty_period,
                sp.has_return_policy, sp.return_window_days, sp.is_replacement_available, sp.replacement_window_days,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                sc.has_return_policy as subcat_has_return_policy, sc.return_window_days as subcat_return_window_days,
                sc.is_replacement_available as subcat_is_replacement_available, sc.replacement_window_days as subcat_replacement_window_days,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (sp.selling_price * (sp.admin_margin_percent / 100)) * (${bvGenerationPct} / 100), ((sp.selling_price - IFNULL(sp.purchase_price, 0)) - ((sp.selling_price * IFNULL(h.gst_percentage, 0)) / 100)) * (${bvGenerationPct} / 100))) as bv_earned,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('attribute_name', attr.name, 'value', av.value)), ']') 
                    FROM product_attributes pa
                    JOIN attribute_values av ON pa.attribute_value_id = av.id
                    JOIN attributes attr ON av.attribute_id = attr.id
                    WHERE pa.product_id = p.id
                ) as attributes,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('id', spv.id, 'title', spv.title, 'color', spv.color, 'size', spv.size, 'sku', spv.sku, 'price', spv.price, 'mrp', spv.mrp, 'bv_earned', ${buildVariantBvSqlExpr(bvGenerationPct)}, 'stock_quantity', spv.stock_quantity, 'variant_image_url', spv.variant_image_url, 'variant_image_urls', spv.variant_image_urls)), ']')
                    FROM seller_product_variants spv WHERE spv.seller_product_id = sp.id AND (spv.is_active = TRUE OR spv.is_active IS NULL)
                ) as variants
            ${baseSelectAndJoins} ${whereString} ${orderByClause} LIMIT ? OFFSET ?
        `;

    const [productsRaw] = await db.query(dataQuery, [
      ...dataQueryParams,
      limitNum,
      offset,
    ]);

    // --- 5. Process the Result (Parse JSON strings & Resolve Policies) ---
    const processedProducts = productsRaw.map((p) => {
      let rawHasReturn;
      if (p.has_return_policy !== null && p.has_return_policy !== undefined) {
        rawHasReturn = (p.has_return_policy === 1 || p.has_return_policy === true || p.has_return_policy === '1' || p.has_return_policy === 'true');
      } else if (p.subcat_has_return_policy !== null && p.subcat_has_return_policy !== undefined) {
        rawHasReturn = (p.subcat_has_return_policy === 1 || p.subcat_has_return_policy === true || p.subcat_has_return_policy === '1' || p.subcat_has_return_policy === 'true');
      } else {
        rawHasReturn = true;
      }

      let rawHasReplacement;
      if (p.is_replacement_available !== null && p.is_replacement_available !== undefined) {
        rawHasReplacement = (p.is_replacement_available === 1 || p.is_replacement_available === true || p.is_replacement_available === '1' || p.is_replacement_available === 'true');
      } else if (p.subcat_is_replacement_available !== null && p.subcat_is_replacement_available !== undefined) {
        rawHasReplacement = (p.subcat_is_replacement_available === 1 || p.subcat_is_replacement_available === true || p.subcat_is_replacement_available === '1' || p.subcat_is_replacement_available === 'true');
      } else {
        rawHasReplacement = true;
      }

      const returnDays = parseInt(p.return_window_days || p.subcat_return_window_days || 7, 10);
      const replacementDays = parseInt(p.replacement_window_days || p.subcat_replacement_window_days || 7, 10);

      return {
        ...p,
        id: p.product_id,
        product_id: p.product_id,
        offer_id: p.offer_id,
        avg_rating: parseFloat(p.avg_rating || 0).toFixed(1),
        total_reviews: parseInt(p.total_reviews || 0, 10),
        discount_percentage: parseFloat(p.discount_percentage || 0),
        discount: parseFloat(p.discount_percentage || 0),
        has_return_policy: rawHasReturn ? 1 : 0,
        return_window_days: returnDays,
        is_replacement_available: rawHasReplacement ? 1 : 0,
        replacement_window_days: replacementDays,
        hasReturnPolicy: rawHasReturn,
        isReplacementAvailable: rawHasReplacement,
        warranty_type: p.warranty_type || 'no_warranty',
        warranty_months: p.warranty_months || 0,
        warranty_period: p.warranty_period || '',
        warranty_covered_by: p.warranty_covered_by || '',
        bv_earned: parseFloat(p.bv_earned || 0).toFixed(2),
        gallery_image_urls: safeJsonParse(p.gallery_image_urls, []),
        attributes: safeJsonParse(p.attributes, []),
        variants: safeJsonParse(p.variants, []),
      };
    });

    // Get total count
    const countQuery = `SELECT COUNT(DISTINCT p.id) as total ${baseSelectAndJoins} ${whereString}`;
    const [countRows] = await db.query(countQuery, queryParams);
    const totalProducts = countRows && countRows[0] && countRows[0].total ? countRows[0].total : 0;

    console.log(`[SEARCH DEBUG RESULT] Total Count=${totalProducts}, Output Products=${processedProducts.length}`);
    if (processedProducts.length > 0) {
      console.log(`[SEARCH DEBUG MATCHES]:`, processedProducts.slice(0, 3).map(p => ({ id: p.id, name: p.name, price: p.selling_price })));
    } else {
      console.log(`[SEARCH DEBUG WARN] 0 products matched.`);
    }
    console.log(`=================== [SEARCH DEBUG END] ===================\n`);

    res.status(200).json({
      status: true,
      data: {
        products: processedProducts,
        pagination: {
          total: totalProducts,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(totalProducts / limitNum),
        },
      },
    });
  } catch (error) {
    console.error("=================== [SEARCH DEBUG ERROR] ===================");
    console.error("Error in searchProducts:", error);
    console.error("===========================================================");
    res.status(500).json({ status: false, message: "Search failed." });
  }
};

exports.getSearchSuggestions = async (req, res) => {
  const { query } = req.query;

  if (!query || query.trim().length < 2) {
    return res.status(200).json({ status: true, data: [] });
  }

  try {
    const parsed = parseSearchQuery(query);
    if (!parsed.clean || parsed.allTokens.length === 0) {
      return res.status(200).json({ status: true, data: [] });
    }

    const whereConditions = [
      "(p.is_active = 1 OR p.is_active = TRUE)",
      "(p.is_deleted = 0 OR p.is_deleted IS NULL)",
      "(sp.is_active = 1 OR sp.is_active = TRUE)",
      "sp.selling_price > 0",
      "(sp.quantity > 0 OR sp.has_variants = 1 OR EXISTS (SELECT 1 FROM seller_product_variants spv WHERE spv.seller_product_id = sp.id AND spv.stock_quantity > 0))"
    ];
    const queryParams = [];

    // Match conditions for allTokens
    const tokenMatches = parsed.allTokens.map((token) => {
      const pat = `%${token.toLowerCase()}%`;
      queryParams.push(pat, pat, pat);
      return `(LOWER(p.name) LIKE ? OR LOWER(b.name) LIKE ? OR LOWER(c.name) LIKE ?)`;
    });

    if (parsed.words.length > 0) {
      for (const w of parsed.words) {
        if (w.length >= 4) {
          tokenMatches.push(`(SOUNDEX(p.name) = SOUNDEX(?) OR SOUNDEX(b.name) = SOUNDEX(?))`);
          queryParams.push(w, w);
        }
      }
    }

    whereConditions.push(`(${tokenMatches.join(" OR ")})`);

    // Suggestions Relevance Ordering
    const orderParams = [];
    const scoreParts = [
      `CASE WHEN LOWER(p.name) = ? THEN 1000 ELSE 0 END`,
      `CASE WHEN LOWER(p.name) LIKE ? THEN 600 ELSE 0 END`,
      `CASE WHEN LOWER(p.name) LIKE ? THEN 300 ELSE 0 END`
    ];
    orderParams.push(parsed.clean, `${parsed.clean}%`, `%${parsed.clean}%`);

    if (parsed.words.length > 1) {
      const allWords = parsed.words.map(() => `LOWER(p.name) LIKE ?`).join(" AND ");
      scoreParts.push(`CASE WHEN (${allWords}) THEN 400 ELSE 0 END`);
      for (const w of parsed.words) {
        orderParams.push(`%${w}%`);
      }
    }

    const suggestionQuery = `
      SELECT p.id, p.name 
      FROM products p
      JOIN seller_products sp ON p.id = sp.product_id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN product_categories c ON p.category_id = c.id
      WHERE ${whereConditions.join(" AND ")}
      GROUP BY p.id, p.name, p.popularity
      ORDER BY (${scoreParts.join(" + ")}) DESC, p.popularity DESC
      LIMIT 15
    `;

    const [suggestions] = await db.query(suggestionQuery, [...queryParams, ...orderParams]).catch(async (e) => {
      console.warn("getSearchSuggestions fallback:", e.message);
      const [fallback] = await db.query(
        `SELECT DISTINCT p.id, p.name 
         FROM products p
         JOIN seller_products sp ON p.id = sp.product_id
         WHERE (p.is_active = 1 OR p.is_active = TRUE)
           AND (p.is_deleted = 0 OR p.is_deleted IS NULL)
           AND (sp.is_active = 1 OR sp.is_active = TRUE)
           AND sp.selling_price > 0
           AND p.name LIKE ? 
         LIMIT 10`,
        [`%${parsed.clean}%`]
      );
      return [fallback];
    });

    res.status(200).json({ status: true, data: suggestions || [] });
  } catch (error) {
    console.error("Error fetching search suggestions:", error);
    res.status(200).json({ status: true, data: [] });
  }
};

// --- NEW PUBLIC CONTROLLER FUNCTION for Product Details ---
exports.getProductForUser = async (req, res) => {
  const { id } = req.params;
  const { pincode } = req.query; // Pincode is optional here
  await ensureWarrantyColumns();

  try {
    const activePincode = (pincode && pincode !== 'null' && pincode !== 'undefined') ? pincode : '';
    
    // Fetch system BV percentage setting
    const [settingsRows] = await db.query(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'bv_generation_pct_of_profit'",
    );
    const bvGenerationPct = settingsRows[0] ? parseFloat(settingsRows[0].setting_value) : 80.0;

    const targetOfferId = req.query.offer_id || req.query.seller_product_id;
    const isSellerProd = req.query.is_seller_product === '1' || req.query.is_seller_product === 'true';

    let whereClause = "(p.id = ? OR sp.id = ?)";
    let orderParams = [activePincode, activePincode, id, id, id];
    let orderByClause = "(CASE WHEN p.id = ? THEN 0 ELSE 1 END), (CASE WHEN sp.has_variants = 1 OR EXISTS(SELECT 1 FROM seller_product_variants v_check WHERE v_check.seller_product_id = sp.id OR v_check.product_id = p.id) THEN 0 ELSE 1 END), sp.selling_price ASC";

    if (targetOfferId) {
      whereClause = "((sp.id = ? AND sp.product_id = ?) OR (p.id = ?))";
      orderParams = [activePincode, activePincode, targetOfferId, id, id, targetOfferId];
      orderByClause = "(CASE WHEN sp.id = ? THEN 0 ELSE 1 END), (CASE WHEN sp.has_variants = 1 OR EXISTS(SELECT 1 FROM seller_product_variants v_check WHERE v_check.seller_product_id = sp.id OR v_check.product_id = p.id) THEN 0 ELSE 1 END), sp.selling_price ASC";
    } else if (isSellerProd) {
      whereClause = "sp.id = ?";
      orderParams = [activePincode, activePincode, id];
      orderByClause = "(CASE WHEN sp.has_variants = 1 OR EXISTS(SELECT 1 FROM seller_product_variants v_check WHERE v_check.seller_product_id = sp.id OR v_check.product_id = p.id) THEN 0 ELSE 1 END), sp.selling_price ASC";
    }

    const query = `
            SELECT 
                p.id as product_id, p.name, p.description, p.main_image_url, p.gallery_image_urls, p.is_universal_pincode,
                b.name as brand_name,
                sp.id as offer_id, sp.seller_id, sp.selling_price, sp.mrp, sp.minimum_order_quantity, sp.quantity as stock_quantity, sp.has_variants,
                sp.warranty_type, sp.warranty_months, sp.warranty_covered_by, sp.warranty_period,
                sp.has_return_policy, sp.return_window_days, sp.is_replacement_available, sp.replacement_window_days,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                psc.has_return_policy as subcat_has_return_policy, psc.return_window_days as subcat_return_window_days,
                psc.is_replacement_available as subcat_is_replacement_available, psc.replacement_window_days as subcat_replacement_window_days,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as seller_name,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as merchant_business_name,
                s.sellerable_type,
                sp.id as seller_product_id,
                sp.purchase_price as _internal_purchase_price,
                sp.admin_margin_percent as _internal_admin_margin_percent,
                IFNULL(h.gst_percentage, 0) as _internal_gst_percentage,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (sp.selling_price * (sp.admin_margin_percent / 100)) * (${bvGenerationPct} / 100), ((sp.selling_price - IFNULL(sp.purchase_price, 0)) - ((sp.selling_price * IFNULL(h.gst_percentage, 0)) / 100)) * (${bvGenerationPct} / 100))) as bv_earned,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('attribute_name', attr.name, 'value', av.value)), ']') 
                    FROM product_attributes pa
                    JOIN attribute_values av ON pa.attribute_value_id = av.id
                    JOIN attributes attr ON av.attribute_id = attr.id
                    WHERE pa.product_id = p.id
                ) as attributes,
                (
                    ? = '' 
                    OR p.is_universal_pincode = 1
                    OR EXISTS (SELECT 1 FROM seller_product_pincodes spp_c WHERE spp_c.seller_product_id = sp.id AND spp_c.pincode = 'ALL')
                    OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id)
                    OR EXISTS (SELECT 1 FROM seller_product_pincodes spp WHERE spp.seller_product_id = sp.id AND spp.pincode = ?)
                ) AS is_serviceable
            FROM products p
            JOIN seller_products sp ON p.id = sp.product_id
            LEFT JOIN product_subcategories psc ON p.subcategory_id = psc.id
            LEFT JOIN sellers s ON sp.seller_id = s.id
            LEFT JOIN merchants m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
            LEFT JOIN brands b ON p.brand_id = b.id
            LEFT JOIN hsn_codes h ON p.hsn_code_id = h.id
            WHERE ${whereClause} AND sp.is_active = TRUE
            ORDER BY ${orderByClause}
            LIMIT 1;
        `;

    const [productRows] = await db.query(query, orderParams);

    if (productRows.length === 0) {
      console.log(`[getProductForUser DEBUG WARN] Product/Offer NOT found for ID: ${id}`);
      return res
        .status(404)
        .json({
          status: false,
          message: "Product not found or is currently unavailable.",
        });
    }

    const product = productRows[0];
    product.id = product.product_id;
    product.is_serviceable = Boolean(product.is_serviceable);
    product.has_variants = Boolean(product.has_variants);
    product.bv_earned = parseFloat(product.bv_earned || 0).toFixed(2);

    // Resolve Product Level vs Subcategory Fallback Policy (Priority Hierarchy)
    let rawHasReturn;
    if (product.has_return_policy !== null && product.has_return_policy !== undefined) {
      rawHasReturn = (product.has_return_policy === 1 || product.has_return_policy === true || product.has_return_policy === '1' || product.has_return_policy === 'true');
    } else if (product.subcat_has_return_policy !== null && product.subcat_has_return_policy !== undefined) {
      rawHasReturn = (product.subcat_has_return_policy === 1 || product.subcat_has_return_policy === true || product.subcat_has_return_policy === '1' || product.subcat_has_return_policy === 'true');
    } else {
      rawHasReturn = true;
    }

    let rawHasReplacement;
    if (product.is_replacement_available !== null && product.is_replacement_available !== undefined) {
      rawHasReplacement = (product.is_replacement_available === 1 || product.is_replacement_available === true || product.is_replacement_available === '1' || product.is_replacement_available === 'true');
    } else if (product.subcat_is_replacement_available !== null && product.subcat_is_replacement_available !== undefined) {
      rawHasReplacement = (product.subcat_is_replacement_available === 1 || product.subcat_is_replacement_available === true || product.subcat_is_replacement_available === '1' || product.subcat_is_replacement_available === 'true');
    } else {
      rawHasReplacement = true;
    }

    const rawReturnDays = product.return_window_days || product.subcat_return_window_days || 7;
    const rawReplacementDays = product.replacement_window_days || product.subcat_replacement_window_days || 7;

    product.has_return_policy = rawHasReturn ? 1 : 0;
    product.is_returnable = rawHasReturn ? 1 : 0;
    product.return_window_days = parseInt(rawReturnDays, 10);
    product.is_replacement_available = rawHasReplacement ? 1 : 0;
    product.replacement_window_days = parseInt(rawReplacementDays, 10);
    product.hasReturnPolicy = rawHasReturn;
    product.isReplacementAvailable = rawHasReplacement;
    product.is_cod_available = (product.is_cod_available !== 0 && product.is_cod_available !== '0' && product.is_cod_available !== false && product.is_cod_available !== 'false');

    // Parse JSON string fields into arrays safely for the frontend
    product.gallery_image_urls = safeJsonParse(product.gallery_image_urls);
    product.attributes = safeJsonParse(product.attributes) || [];

    // Fetch active in-stock variants directly (avoids GROUP_CONCAT truncation and cross-offer stale variants)
    let [variantRows] = await db.query(
      `SELECT id, title, color, size, sku, price, mrp, purchase_price, stock_quantity, variant_image_url, variant_image_urls
       FROM seller_product_variants
       WHERE seller_product_id = ?
         AND (is_active = 1 OR is_active = TRUE OR is_active IS NULL)
         AND is_active != 0
         AND stock_quantity > 0
       ORDER BY id ASC`,
      [product.offer_id]
    ).catch(() => [[]]);

    if ((!variantRows || variantRows.length === 0) && product.has_variants) {
      const [legacyRows] = await db.query(
        `SELECT id, title, color, size, sku, price, mrp, purchase_price, stock_quantity, variant_image_url, variant_image_urls
         FROM seller_product_variants
         WHERE product_id = ? AND seller_product_id IS NULL
           AND (is_active = 1 OR is_active = TRUE OR is_active IS NULL)
           AND is_active != 0
           AND stock_quantity > 0
         ORDER BY id ASC`,
        [product.product_id]
      ).catch(() => [[]]);
      variantRows = legacyRows || [];
    }

    const parsedVariants = (variantRows || []).map((v) => ({
      ...v,
      variant_image_urls: safeJsonParse(v.variant_image_urls, []),
    }));
    product.variants = attachVariantBv(
      parsedVariants,
      {
        selling_price: product.selling_price,
        purchase_price: product._internal_purchase_price,
        gst_percentage: product._internal_gst_percentage,
        admin_margin_percent: product._internal_admin_margin_percent,
      },
      bvGenerationPct
    );
    delete product._internal_purchase_price;
    delete product._internal_admin_margin_percent;
    delete product._internal_gst_percentage;
    product.has_variants = Boolean(product.variants.length > 0);

    console.log(`[getProductForUser DEBUG SUCCESS] fetched product_id=${product.product_id}, offer_id=${product.offer_id}, warranty_type=${product.warranty_type}, warranty_months=${product.warranty_months}, warranty_period=${product.warranty_period}, warranty_covered=${product.warranty_covered_by}, has_return=${product.has_return_policy}, is_replacement=${product.is_replacement_available}`);

    res.status(200).json({ status: true, data: product });
  } catch (error) {
    console.error("Error fetching product for user:", error);
    res
      .status(500)
      .json({ status: false, message: "An internal server error occurred." });
  }
};

/**
 * @desc   Fetch products by sub-category ID, available at a specific pincode.
 * @route  GET /api/products/by-category/:categoryId
 * @access Public
 */
// exports.getProductsByCategory = async (req, res) => {
//   try {
//     const { categoryId } = req.params;
//     const { pincode, page = 1 } = req.query;
//     const limit = 20;
//     const offset = (page - 1) * limit;

//     if (!categoryId || !pincode) {
//       return res
//         .status(400)
//         .json({
//           status: false,
//           message: "Category ID and Pincode are required.",
//         });
//     }

//     const [settingsRows] = await db.query(
//       "SELECT setting_value FROM app_settings WHERE setting_key = 'bv_generation_pct_of_profit'",
//     );
//     const bvSetting = settingsRows[0];
//     const bvGenerationPct = bvSetting
//       ? parseFloat(bvSetting.setting_value)
//       : 80.0;

//     const query = `
//             SELECT 
//                 p.id, 
//                 p.name, 
//                 p.slug, 
//                 p.description,
//                 p.main_image_url,
//                 sp.selling_price, 
//                 sp.mrp, 
//                 sp.minimum_order_quantity,
//                 ((sp.selling_price / (1 + (h.gst_percentage / 100))) - sp.purchase_price) * (? / 100) as bv_earned
//             FROM 
//                 products AS p
//             JOIN 
//                 seller_products AS sp ON p.id = sp.product_id
//             JOIN 
//                 seller_product_pincodes AS spp ON sp.id = spp.seller_product_id
//             LEFT JOIN 
//                 hsn_codes AS h ON p.hsn_code_id = h.id
//             WHERE 
//                 p.subcategory_id = ? 
//                 AND spp.pincode = ?
//                 AND p.is_active = 1
//                 AND p.is_deleted = 0
//                 AND sp.is_active = 1
//                 AND sp.selling_price > 0 -- This line is crucial to hide bad data
//             LIMIT ?
//             OFFSET ?;
//         `;

//     const [products] = await db.query(query, [
//       bvGenerationPct,
//       categoryId,
//       pincode,
//       limit,
//       offset,
//     ]);

//     // res.status(200).json({
//     //     status: true,
//     //     data: products,
//     // });

//     const response = {
//       status: true,
//       data: products,
//     };

//     console.log("API Response:", response);

//     res.status(200).json(response);
//   } catch (error) {
//     console.error("Error in getProductsByCategory:", error);
//     res.status(500).json({ status: false, message: "Internal server error." });
//   }
// };




// Testing with image


/**
 * @desc   Fetch products by sub-category ID, available at a specific pincode.
 * @route  GET /api/products/by-category/:categoryId
 * @access Public
 */
exports.getProductsByCategory = async (req, res) => {
  try {
    await ensureWarrantyColumns();
    const { categoryId } = req.params;
    const { pincode, page = 1, limit = 40 } = req.query;
    const limitNum = parseInt(limit, 10);
    const pageNum = parseInt(page, 10);
    const offset = (pageNum - 1) * limitNum;
    const isPincodeProvided = pincode && pincode !== 'ALL' && pincode !== 'null' && pincode !== 'undefined';

    if (!categoryId) {
      return res.status(400).json({ status: false, message: "Category ID is required." });
    }

    const [settingsRows] = await db.query(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'bv_generation_pct_of_profit'",
    );
    const bvGenerationPct = settingsRows[0] ? parseFloat(settingsRows[0].setting_value) : 80.0;

    let query = '';
    let countQuery = '';
    let queryParams = [];
    let countParams = [];

    const variantsSubquery = `
      (
        SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('id', spv.id, 'title', spv.title, 'color', spv.color, 'size', spv.size, 'sku', spv.sku, 'price', spv.price, 'mrp', spv.mrp, 'bv_earned', ${buildVariantBvSqlExpr(bvGenerationPct)}, 'stock_quantity', spv.stock_quantity, 'variant_image_url', spv.variant_image_url, 'variant_image_urls', spv.variant_image_urls)), ']')
        FROM seller_product_variants spv WHERE spv.seller_product_id = sp.id AND (spv.is_active = TRUE OR spv.is_active IS NULL)
      ) as variants
    `;

    if (isPincodeProvided) {
      query = `
            SELECT 
                p.id, p.id as product_id, p.name, p.slug, p.description, p.main_image_url, p.gallery_image_urls, p.popularity,
                b.name as brand_name, sp.id as offer_id, sp.id as seller_product_id, sp.seller_id, sp.selling_price, sp.mrp, sp.minimum_order_quantity, sp.quantity as stock_quantity, sp.has_variants,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as seller_name,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as merchant_business_name,
                s.sellerable_type,
                sp.warranty_type, sp.warranty_months, sp.warranty_covered_by, sp.warranty_period,
                sp.has_return_policy, sp.return_window_days, sp.is_replacement_available, sp.replacement_window_days,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                psc.has_return_policy as subcat_has_return_policy, psc.return_window_days as subcat_return_window_days,
                psc.is_replacement_available as subcat_is_replacement_available, psc.replacement_window_days as subcat_replacement_window_days,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (sp.selling_price * (sp.admin_margin_percent / 100)) * (? / 100), ((sp.selling_price - IFNULL(sp.purchase_price, 0)) - ((sp.selling_price * IFNULL(h.gst_percentage, 0)) / 100)) * (? / 100))) as bv_earned,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('attribute_name', attr.name, 'value', av.value)), ']') 
                    FROM product_attributes pa
                    JOIN attribute_values av ON pa.attribute_value_id = av.id
                    JOIN attributes attr ON av.attribute_id = attr.id
                    WHERE pa.product_id = p.id
                ) as attributes,
                ${variantsSubquery}
            FROM products AS p
            JOIN seller_products AS sp ON p.id = sp.product_id
            LEFT JOIN product_subcategories AS psc ON p.subcategory_id = psc.id
            LEFT JOIN seller_product_pincodes AS spp ON sp.id = spp.seller_product_id
            LEFT JOIN sellers AS s ON sp.seller_id = s.id
            LEFT JOIN merchants AS m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
            LEFT JOIN brands AS b ON p.brand_id = b.id
            LEFT JOIN hsn_codes AS h ON p.hsn_code_id = h.id
            WHERE p.category_id = ? 
                AND (p.is_universal_pincode = 1 OR spp.pincode = ? OR spp.pincode = 'ALL' OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
                AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
            GROUP BY sp.id ORDER BY p.popularity DESC LIMIT ? OFFSET ?;
      `;
      queryParams = [bvGenerationPct, bvGenerationPct, categoryId, pincode, limitNum, offset];

      countQuery = `
        SELECT COUNT(DISTINCT sp.id) as total FROM products AS p
        JOIN seller_products AS sp ON p.id = sp.product_id
        LEFT JOIN seller_product_pincodes AS spp ON sp.id = spp.seller_product_id
        WHERE p.category_id = ? AND (p.is_universal_pincode = 1 OR spp.pincode = ? OR spp.pincode = 'ALL' OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
          AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
      `;
      countParams = [categoryId, pincode];
    } else {
      query = `
            SELECT 
                p.id, p.id as product_id, p.name, p.slug, p.description, p.main_image_url, p.gallery_image_urls, p.popularity,
                b.name as brand_name, sp.id as offer_id, sp.id as seller_product_id, sp.seller_id, sp.selling_price, sp.mrp, sp.minimum_order_quantity, sp.quantity as stock_quantity, sp.has_variants,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as seller_name,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as merchant_business_name,
                s.sellerable_type,
                sp.warranty_type, sp.warranty_months, sp.warranty_covered_by, sp.warranty_period,
                sp.has_return_policy, sp.return_window_days, sp.is_replacement_available, sp.replacement_window_days,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                psc.has_return_policy as subcat_has_return_policy, psc.return_window_days as subcat_return_window_days,
                psc.is_replacement_available as subcat_is_replacement_available, psc.replacement_window_days as subcat_replacement_window_days,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (sp.selling_price * (sp.admin_margin_percent / 100)) * (? / 100), ((sp.selling_price - IFNULL(sp.purchase_price, 0)) - ((sp.selling_price * IFNULL(h.gst_percentage, 0)) / 100)) * (? / 100))) as bv_earned,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('attribute_name', attr.name, 'value', av.value)), ']') 
                    FROM product_attributes pa
                    JOIN attribute_values av ON pa.attribute_value_id = av.id
                    JOIN attributes attr ON av.attribute_id = attr.id
                    WHERE pa.product_id = p.id
                ) as attributes,
                ${variantsSubquery}
            FROM products AS p
            JOIN seller_products AS sp ON p.id = sp.product_id
            LEFT JOIN product_subcategories AS psc ON p.subcategory_id = psc.id
            LEFT JOIN sellers AS s ON sp.seller_id = s.id
            LEFT JOIN merchants AS m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
            LEFT JOIN brands AS b ON p.brand_id = b.id
            LEFT JOIN hsn_codes AS h ON p.hsn_code_id = h.id
            WHERE p.category_id = ? 
                AND (p.is_universal_pincode = 1 OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
                AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
            GROUP BY sp.id ORDER BY p.popularity DESC LIMIT ? OFFSET ?;
      `;
      queryParams = [bvGenerationPct, bvGenerationPct, categoryId, limitNum, offset];

      countQuery = `
        SELECT COUNT(DISTINCT sp.id) as total FROM products AS p
        JOIN seller_products AS sp ON p.id = sp.product_id
        WHERE p.category_id = ? 
          AND (p.is_universal_pincode = 1 OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
          AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
      `;
      countParams = [categoryId];
    }

    await db.query("SET SESSION group_concat_max_len = 100000").catch(() => {});
    const [products] = await db.query(query, queryParams);
    const [countRows] = await db.query(countQuery, countParams);
    const totalRecords = countRows[0] ? countRows[0].total : 0;

    const formattedProducts = products.map(p => {
      let rawHasReturn;
      if (p.has_return_policy !== null && p.has_return_policy !== undefined) {
        rawHasReturn = (p.has_return_policy === 1 || p.has_return_policy === true || p.has_return_policy === '1' || p.has_return_policy === 'true');
      } else if (p.subcat_has_return_policy !== null && p.subcat_has_return_policy !== undefined) {
        rawHasReturn = (p.subcat_has_return_policy === 1 || p.subcat_has_return_policy === true || p.subcat_has_return_policy === '1' || p.subcat_has_return_policy === 'true');
      } else {
        rawHasReturn = true;
      }

      let rawHasReplacement;
      if (p.is_replacement_available !== null && p.is_replacement_available !== undefined) {
        rawHasReplacement = (p.is_replacement_available === 1 || p.is_replacement_available === true || p.is_replacement_available === '1' || p.is_replacement_available === 'true');
      } else if (p.subcat_is_replacement_available !== null && p.subcat_is_replacement_available !== undefined) {
        rawHasReplacement = (p.subcat_is_replacement_available === 1 || p.subcat_is_replacement_available === true || p.subcat_is_replacement_available === '1' || p.subcat_is_replacement_available === 'true');
      } else {
        rawHasReplacement = true;
      }

      const returnDays = parseInt(p.return_window_days || p.subcat_return_window_days || 7, 10);
      const replacementDays = parseInt(p.replacement_window_days || p.subcat_replacement_window_days || 7, 10);

      const effectiveSellerName = p.seller_name || p.merchant_business_name || 'Earn24 Official';

      return {
        ...p,
        id: p.id,
        product_id: p.id,
        seller_name: effectiveSellerName,
        merchant_business_name: effectiveSellerName,
        offer_id: p.offer_id,
        seller_product_id: p.offer_id,
        has_variants: Boolean(p.has_variants),
        has_return_policy: rawHasReturn ? 1 : 0,
        return_window_days: returnDays,
        is_replacement_available: rawHasReplacement ? 1 : 0,
        replacement_window_days: replacementDays,
        hasReturnPolicy: rawHasReturn,
        isReplacementAvailable: rawHasReplacement,
        warranty_type: p.warranty_type || 'no_warranty',
        warranty_months: p.warranty_months || 0,
        warranty_period: p.warranty_period || '',
        warranty_covered_by: p.warranty_covered_by || '',
        bv_earned: parseFloat(p.bv_earned || 0).toFixed(2),
        attributes: safeJsonParse(p.attributes, []),
        gallery_image_urls: safeJsonParse(p.gallery_image_urls, []),
        variants: safeJsonParse(p.variants, [])
      };
    });

    res.status(200).json({
      status: true,
      data: formattedProducts,
      pagination: {
        total: totalRecords,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalRecords / limitNum)
      }
    });

  } catch (error) {
    console.error("Error in getProductsByCategory:", error);
    res.status(500).json({ status: false, message: "Internal server error." });
  }
};

exports.getProductsBySubcategory = async (req, res) => {
  try {
    await ensureWarrantyColumns();
    const { subcategoryId } = req.params;
    const { pincode, page = 1, limit = 40 } = req.query;
    const limitNum = parseInt(limit, 10);
    const pageNum = parseInt(page, 10);
    const offset = (pageNum - 1) * limitNum;
    const isPincodeProvided = pincode && pincode !== 'ALL' && pincode !== 'null' && pincode !== 'undefined';

    if (!subcategoryId) {
      return res.status(400).json({ status: false, message: "Subcategory ID is required." });
    }

    const [settingsRows] = await db.query(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'bv_generation_pct_of_profit'",
    );
    const bvGenerationPct = settingsRows[0] ? parseFloat(settingsRows[0].setting_value) : 80.0;

    let query = '';
    let countQuery = '';
    let queryParams = [];
    let countParams = [];

    const variantsSubquery = `
      (
        SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('id', spv.id, 'title', spv.title, 'color', spv.color, 'size', spv.size, 'sku', spv.sku, 'price', spv.price, 'mrp', spv.mrp, 'bv_earned', ${buildVariantBvSqlExpr(bvGenerationPct)}, 'stock_quantity', spv.stock_quantity, 'variant_image_url', spv.variant_image_url, 'variant_image_urls', spv.variant_image_urls)), ']')
        FROM seller_product_variants spv WHERE spv.seller_product_id = sp.id AND (spv.is_active = TRUE OR spv.is_active IS NULL)
      ) as variants
    `;

    if (isPincodeProvided) {
      query = `
            SELECT 
                p.id, p.id as product_id, p.name, p.slug, p.description, p.main_image_url, p.gallery_image_urls, p.popularity,
                b.name as brand_name, sp.id as offer_id, sp.id as seller_product_id, sp.seller_id, sp.selling_price, sp.mrp, sp.minimum_order_quantity, sp.quantity as stock_quantity, sp.has_variants,
                COALESCE(m.business_name, s.display_name, 'Earn24 Official') as seller_name,
                COALESCE(m.business_name, s.display_name, 'Earn24 Official') as merchant_business_name,
                s.sellerable_type,
                sp.warranty_type, sp.warranty_months, sp.warranty_covered_by, sp.warranty_period,
                sp.has_return_policy, sp.return_window_days, sp.is_replacement_available, sp.replacement_window_days,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                psc.has_return_policy as subcat_has_return_policy, psc.return_window_days as subcat_return_window_days,
                psc.is_replacement_available as subcat_is_replacement_available, psc.replacement_window_days as subcat_replacement_window_days,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (sp.selling_price * (sp.admin_margin_percent / 100)) * (? / 100), ((sp.selling_price - IFNULL(sp.purchase_price, 0)) - ((sp.selling_price * IFNULL(h.gst_percentage, 0)) / 100)) * (? / 100))) as bv_earned,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('attribute_name', attr.name, 'value', av.value)), ']') 
                    FROM product_attributes pa
                    JOIN attribute_values av ON pa.attribute_value_id = av.id
                    JOIN attributes attr ON av.attribute_id = attr.id
                    WHERE pa.product_id = p.id
                ) as attributes,
                ${variantsSubquery}
            FROM products AS p
            JOIN seller_products AS sp ON p.id = sp.product_id
            LEFT JOIN product_subcategories AS psc ON p.subcategory_id = psc.id
            LEFT JOIN seller_product_pincodes AS spp ON sp.id = spp.seller_product_id
            LEFT JOIN sellers AS s ON sp.seller_id = s.id
            LEFT JOIN merchants AS m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
            LEFT JOIN brands AS b ON p.brand_id = b.id
            LEFT JOIN hsn_codes AS h ON p.hsn_code_id = h.id
            WHERE p.subcategory_id = ? 
                AND (p.is_universal_pincode = 1 OR spp.pincode = ? OR spp.pincode = 'ALL' OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
                AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
            GROUP BY sp.id ORDER BY p.popularity DESC LIMIT ? OFFSET ?;
      `;
      queryParams = [bvGenerationPct, bvGenerationPct, subcategoryId, pincode, limitNum, offset];

      countQuery = `
        SELECT COUNT(DISTINCT sp.id) as total FROM products AS p
        JOIN seller_products AS sp ON p.id = sp.product_id
        LEFT JOIN seller_product_pincodes AS spp ON sp.id = spp.seller_product_id
        WHERE p.subcategory_id = ? AND (p.is_universal_pincode = 1 OR spp.pincode = ? OR spp.pincode = 'ALL' OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
          AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
      `;
      countParams = [subcategoryId, pincode];
    } else {
      query = `
            SELECT 
                p.id, p.id as product_id, p.name, p.slug, p.description, p.main_image_url, p.gallery_image_urls, p.popularity,
                b.name as brand_name, sp.id as offer_id, sp.id as seller_product_id, sp.seller_id, sp.selling_price, sp.mrp, sp.minimum_order_quantity, sp.quantity as stock_quantity, sp.has_variants,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as seller_name,
                COALESCE(
                    NULLIF(m.business_name, ''),
                    NULLIF(m.owner_name, ''),
                    CASE WHEN s.display_name != 'Merchant' THEN NULLIF(s.display_name, '') ELSE NULL END,
                    'Earn24 Official'
                ) as merchant_business_name,
                s.sellerable_type,
                sp.warranty_type, sp.warranty_months, sp.warranty_covered_by, sp.warranty_period,
                sp.has_return_policy, sp.return_window_days, sp.is_replacement_available, sp.replacement_window_days,
                IFNULL(sp.is_cod_available, 1) as is_cod_available,
                psc.has_return_policy as subcat_has_return_policy, psc.return_window_days as subcat_return_window_days,
                psc.is_replacement_available as subcat_is_replacement_available, psc.replacement_window_days as subcat_replacement_window_days,
                GREATEST(0, IF(IFNULL(sp.admin_margin_percent, 0) > 0, (sp.selling_price * (sp.admin_margin_percent / 100)) * (? / 100), ((sp.selling_price - IFNULL(sp.purchase_price, 0)) - ((sp.selling_price * IFNULL(h.gst_percentage, 0)) / 100)) * (? / 100))) as bv_earned,
                (
                    SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT('attribute_name', attr.name, 'value', av.value)), ']') 
                    FROM product_attributes pa
                    JOIN attribute_values av ON pa.attribute_value_id = av.id
                    JOIN attributes attr ON av.attribute_id = attr.id
                    WHERE pa.product_id = p.id
                ) as attributes,
                ${variantsSubquery}
            FROM products AS p
            JOIN seller_products AS sp ON p.id = sp.product_id
            LEFT JOIN product_subcategories AS psc ON p.subcategory_id = psc.id
            LEFT JOIN sellers AS s ON sp.seller_id = s.id
            LEFT JOIN merchants AS m ON (s.sellerable_type = 'Merchant' AND s.sellerable_id = m.id)
            LEFT JOIN brands AS b ON p.brand_id = b.id
            LEFT JOIN hsn_codes AS h ON p.hsn_code_id = h.id
            WHERE p.subcategory_id = ? 
                AND (p.is_universal_pincode = 1 OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
                AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
            GROUP BY sp.id ORDER BY p.popularity DESC LIMIT ? OFFSET ?;
      `;
      queryParams = [bvGenerationPct, bvGenerationPct, subcategoryId, limitNum, offset];

      countQuery = `
        SELECT COUNT(DISTINCT sp.id) as total FROM products AS p
        JOIN seller_products AS sp ON p.id = sp.product_id
        WHERE p.subcategory_id = ? 
          AND (p.is_universal_pincode = 1 OR NOT EXISTS (SELECT 1 FROM seller_product_pincodes spp_check WHERE spp_check.seller_product_id = sp.id))
          AND p.is_active = 1 AND p.is_deleted = 0 AND sp.is_active = 1 AND sp.selling_price > 0
      `;
      countParams = [subcategoryId];
    }

    await db.query("SET SESSION group_concat_max_len = 100000").catch(() => {});
    const [products] = await db.query(query, queryParams);
    const [countRows] = await db.query(countQuery, countParams);
    const totalRecords = countRows[0] ? countRows[0].total : 0;

    const formattedProducts = products.map(p => {
      let rawHasReturn;
      if (p.has_return_policy !== null && p.has_return_policy !== undefined) {
        rawHasReturn = (p.has_return_policy === 1 || p.has_return_policy === true || p.has_return_policy === '1' || p.has_return_policy === 'true');
      } else if (p.subcat_has_return_policy !== null && p.subcat_has_return_policy !== undefined) {
        rawHasReturn = (p.subcat_has_return_policy === 1 || p.subcat_has_return_policy === true || p.subcat_has_return_policy === '1' || p.subcat_has_return_policy === 'true');
      } else {
        rawHasReturn = true;
      }

      let rawHasReplacement;
      if (p.is_replacement_available !== null && p.is_replacement_available !== undefined) {
        rawHasReplacement = (p.is_replacement_available === 1 || p.is_replacement_available === true || p.is_replacement_available === '1' || p.is_replacement_available === 'true');
      } else if (p.subcat_is_replacement_available !== null && p.subcat_is_replacement_available !== undefined) {
        rawHasReplacement = (p.subcat_is_replacement_available === 1 || p.subcat_is_replacement_available === true || p.subcat_is_replacement_available === '1' || p.subcat_is_replacement_available === 'true');
      } else {
        rawHasReplacement = true;
      }

      const returnDays = parseInt(p.return_window_days || p.subcat_return_window_days || 7, 10);
      const replacementDays = parseInt(p.replacement_window_days || p.subcat_replacement_window_days || 7, 10);

      return {
        ...p,
        product_id: p.id,
        seller_name: p.seller_name || p.merchant_business_name || 'Earn24 Official',
        merchant_business_name: p.merchant_business_name || p.seller_name || 'Earn24 Official',
        seller_product_id: p.offer_id,
        has_variants: Boolean(p.has_variants),
        has_return_policy: rawHasReturn ? 1 : 0,
        return_window_days: returnDays,
        is_replacement_available: rawHasReplacement ? 1 : 0,
        replacement_window_days: replacementDays,
        hasReturnPolicy: rawHasReturn,
        isReplacementAvailable: rawHasReplacement,
        warranty_type: p.warranty_type || 'no_warranty',
        warranty_months: p.warranty_months || 0,
        warranty_period: p.warranty_period || '',
        warranty_covered_by: p.warranty_covered_by || '',
        bv_earned: parseFloat(p.bv_earned || 0).toFixed(2),
        attributes: safeJsonParse(p.attributes, []),
        gallery_image_urls: safeJsonParse(p.gallery_image_urls, []),
        variants: safeJsonParse(p.variants, [])
      };
    });

    res.status(200).json({
      status: true,
      data: formattedProducts,
      pagination: {
        total: totalRecords,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalRecords / limitNum)
      }
    });

  } catch (error) {
    console.error("Error in getProductsBySubcategory:", error);
    res.status(500).json({ status: false, message: "Internal server error." });
  }
};

exports.checkPincodeServiceability = async (req, res) => {
    try {
        const { pincode } = req.params;
        if (!pincode || !/^[1-9][0-9]{5}$/.test(pincode.trim())) {
            return res.status(400).json({ status: false, message: "Invalid 6-digit Indian pincode format (e.g., 828207, 110001)." });
        }

        const cleanPin = pincode.trim();
        const [rows] = await db.query(
            "SELECT count(*) as total FROM seller_product_pincodes WHERE pincode = ? OR pincode = 'ALL'",
            [cleanPin]
        );

        const isLocalAvailable = rows[0]?.total > 0;

        res.json({
            status: true,
            pincode: cleanPin,
            serviceable: true,
            localOffersCount: rows[0]?.total || 0,
            message: isLocalAvailable
                ? `Pincode ${cleanPin} is active with local seller offers!`
                : `Pincode ${cleanPin} is valid! Pan-India products delivered to this pincode.`
        });
    } catch (e) {
        console.error("checkPincodeServiceability error:", e);
        res.status(500).json({ status: false, message: "Could not verify pincode." });
    }
};

/**
 * Validates a list of product/offer IDs and returns only those that are currently active, live, and in-stock.
 */
exports.filterActiveProducts = async (req, res) => {
    try {
        const rawIds = req.body.product_ids || req.body.ids || [];
        if (!Array.isArray(rawIds) || rawIds.length === 0) {
            return res.status(200).json({ status: true, active_ids: [] });
        }

        const cleanIds = rawIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0);
        if (cleanIds.length === 0) {
            return res.status(200).json({ status: true, active_ids: [] });
        }

        const [rows] = await db.query(
            `SELECT DISTINCT p.id as product_id, sp.id as offer_id
             FROM products p
             JOIN seller_products sp ON p.id = sp.product_id
             WHERE (p.id IN (?) OR sp.id IN (?))
               AND p.is_active = 1
               AND p.is_deleted = 0
               AND sp.is_active = 1
               AND sp.quantity > 0`,
            [cleanIds, cleanIds]
        );

        const activeIdSet = new Set();
        rows.forEach(r => {
            if (r.product_id) activeIdSet.add(r.product_id);
            if (r.offer_id) activeIdSet.add(r.offer_id);
        });

        return res.status(200).json({
            status: true,
            active_ids: Array.from(activeIdSet)
        });
    } catch (error) {
        console.error("Error in filterActiveProducts:", error);
        return res.status(500).json({ status: false, message: "Failed to filter active products", error: error.message });
    }
};

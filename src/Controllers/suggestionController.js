const db = require('../../db');

const VALID_CATEGORIES = [
  'Product Request',
  'App Improvement',
  'Delivery & Packaging',
  'Pricing & Offers',
  'Other',
];

const VALID_STATUSES = ['NEW', 'REVIEWED', 'IN_PROGRESS', 'IMPLEMENTED', 'CLOSED'];

let tableEnsured = false;

async function ensureSuggestionsTable() {
  if (tableEnsured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_suggestions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      category VARCHAR(60) NOT NULL DEFAULT 'Other',
      subject VARCHAR(150) NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status ENUM('NEW', 'REVIEWED', 'IN_PROGRESS', 'IMPLEMENTED', 'CLOSED') DEFAULT 'NEW',
      admin_note TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_user_suggestions_user_id (user_id),
      INDEX idx_user_suggestions_status (status)
    ) ENGINE=InnoDB
  `);
  tableEnsured = true;
}

exports.createSuggestion = async (req, res) => {
  try {
    await ensureSuggestionsTable();
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ status: false, message: 'Unauthorized user.' });
    }

    const rawCategory = String(req.body.category || 'Other').trim();
    const category = VALID_CATEGORIES.includes(rawCategory) ? rawCategory : rawCategory.slice(0, 60) || 'Other';
    const rawSubject = String(req.body.subject || '').trim().slice(0, 150);
    const rawMessage = String(req.body.message || '').trim();

    if (rawMessage.length < 5) {
      return res.status(400).json({
        status: false,
        message: 'Please write at least 5 characters for your suggestion.',
      });
    }

    const [result] = await db.query(
      `INSERT INTO user_suggestions (user_id, category, subject, message) VALUES (?, ?, ?, ?)`,
      [userId, category, rawSubject, rawMessage.slice(0, 2000)]
    );

    const [rows] = await db.query(`SELECT * FROM user_suggestions WHERE id = ?`, [result.insertId]);

    return res.status(201).json({
      status: true,
      message: 'Thank you! Your suggestion has been submitted.',
      data: rows[0],
    });
  } catch (error) {
    console.error('Error creating suggestion:', error);
    return res.status(500).json({ status: false, message: 'Failed to submit suggestion.' });
  }
};

exports.getMySuggestions = async (req, res) => {
  try {
    await ensureSuggestionsTable();
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ status: false, message: 'Unauthorized user.' });
    }

    const [rows] = await db.query(
      `SELECT id, category, subject, message, status, admin_note, created_at, updated_at
       FROM user_suggestions
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );

    return res.status(200).json({ status: true, data: rows });
  } catch (error) {
    console.error('Error fetching user suggestions:', error);
    return res.status(500).json({ status: false, message: 'Failed to load suggestions.' });
  }
};

exports.getAllSuggestionsAdmin = async (req, res) => {
  try {
    await ensureSuggestionsTable();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;
    const statusFilter = String(req.query.status || '').trim().toUpperCase();
    const categoryFilter = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim();

    const conditions = [];
    const params = [];

    if (statusFilter && statusFilter !== 'ALL' && VALID_STATUSES.includes(statusFilter)) {
      conditions.push('s.status = ?');
      params.push(statusFilter);
    }
    if (categoryFilter && categoryFilter !== 'ALL') {
      conditions.push('s.category = ?');
      params.push(categoryFilter);
    }
    if (search) {
      const like = `%${search}%`;
      conditions.push('(s.subject LIKE ? OR s.message LIKE ? OR u.full_name LIKE ? OR u.mobile_number LIKE ? OR u.username LIKE ?)');
      params.push(like, like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [
      [rows],
      [countRows],
      [statRows],
    ] = await Promise.all([
      db.query(
        `SELECT s.id, s.user_id, s.category, s.subject, s.message, s.status, s.admin_note,
                s.created_at, s.updated_at,
                u.full_name, u.mobile_number, u.email, u.username
         FROM user_suggestions s
         LEFT JOIN users u ON s.user_id = u.id
         ${whereClause}
         ORDER BY s.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
      db.query(
        `SELECT COUNT(*) AS total
         FROM user_suggestions s
         LEFT JOIN users u ON s.user_id = u.id
         ${whereClause}`,
        params
      ),
      db.query(
        `SELECT status, COUNT(*) AS count FROM user_suggestions GROUP BY status`
      ),
    ]);

    const stats = { total: 0, NEW: 0, REVIEWED: 0, IN_PROGRESS: 0, IMPLEMENTED: 0, CLOSED: 0 };
    for (const r of statRows) {
      stats[r.status] = r.count;
      stats.total += r.count;
    }

    const totalRecords = countRows[0]?.total || 0;

    return res.status(200).json({
      status: true,
      data: rows,
      stats,
      pagination: {
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalRecords / limit)),
        totalRecords,
      },
    });
  } catch (error) {
    console.error('Error fetching admin suggestions:', error);
    return res.status(500).json({ status: false, message: 'Failed to load suggestions.' });
  }
};

exports.updateSuggestionStatusAdmin = async (req, res) => {
  try {
    await ensureSuggestionsTable();
    const { id } = req.params;
    const { status, admin_note } = req.body;

    const updates = [];
    const params = [];

    if (status !== undefined) {
      const normalizedStatus = String(status).trim().toUpperCase();
      if (!VALID_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({ status: false, message: 'Invalid status value.' });
      }
      updates.push('status = ?');
      params.push(normalizedStatus);
    }

    if (admin_note !== undefined) {
      updates.push('admin_note = ?');
      params.push(admin_note ? String(admin_note).trim().slice(0, 1000) : null);
    }

    if (updates.length === 0) {
      return res.status(400).json({ status: false, message: 'No fields to update.' });
    }

    params.push(id);
    const [result] = await db.query(
      `UPDATE user_suggestions SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ status: false, message: 'Suggestion not found.' });
    }

    const [rows] = await db.query(`SELECT * FROM user_suggestions WHERE id = ?`, [id]);
    return res.status(200).json({
      status: true,
      message: 'Suggestion updated successfully.',
      data: rows[0],
    });
  } catch (error) {
    console.error('Error updating suggestion:', error);
    return res.status(500).json({ status: false, message: 'Failed to update suggestion.' });
  }
};

exports.deleteSuggestionAdmin = async (req, res) => {
  try {
    await ensureSuggestionsTable();
    const { id } = req.params;
    const [result] = await db.query(`DELETE FROM user_suggestions WHERE id = ?`, [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ status: false, message: 'Suggestion not found.' });
    }
    return res.status(200).json({ status: true, message: 'Suggestion deleted.' });
  } catch (error) {
    console.error('Error deleting suggestion:', error);
    return res.status(500).json({ status: false, message: 'Failed to delete suggestion.' });
  }
};

const db = require('../config/db');

exports.getStats = async (req, res) => {
  try {
    const userId = req.user.id;

    const projects = await db.query(
      `SELECT COUNT(*) FROM projects p
      JOIN project_members pm ON p.id = pm.project_id
      WHERE pm.user_id = $1`,
      [userId]
    );

    const tasks = await db.query(
      `SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE status = 'pending') as pending,
        COUNT(*) FILTER (WHERE status = 'in_progress') as in_progress,
        COUNT(*) FILTER (WHERE status = 'completed') as completed
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      JOIN project_members pm ON p.id = pm.project_id
      WHERE pm.user_id = $1`,
      [userId]
    );

    const overdue = await db.query(
      `SELECT t.*, p.name as project_name, u.name as assigned_to_name
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      JOIN project_members pm ON p.id = pm.project_id
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE pm.user_id = $1
      AND t.status != 'completed'
      AND t.due_date < CURRENT_DATE
      ORDER BY t.due_date ASC`,
      [userId]
    );

    const recentTasks = await db.query(
      `SELECT t.*, p.name as project_name, u.name as assigned_to_name
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      JOIN project_members pm ON p.id = pm.project_id
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE pm.user_id = $1
      ORDER BY t.created_at DESC LIMIT 10`,
      [userId]
    );

    res.json({
      totalProjects: parseInt(projects.rows[0].count),
      tasks: tasks.rows[0],
      overdue: overdue.rows,
      recentTasks: recentTasks.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.created_at,
      COUNT(DISTINCT p.id) as project_count,
      COUNT(DISTINCT t.id) as task_count
      FROM users u
      LEFT JOIN project_members pm ON u.id = pm.user_id
      LEFT JOIN projects p ON pm.project_id = p.id
      LEFT JOIN tasks t ON u.id = t.assigned_to
      GROUP BY u.id
      ORDER BY u.name`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getAdminStats = async (req, res) => {
  try {
    const totalUsers = await db.query('SELECT COUNT(*) FROM users');
    const totalProjects = await db.query('SELECT COUNT(*) FROM projects');
    const totalTasks = await db.query('SELECT COUNT(*) FROM tasks');
    const tasksByStatus = await db.query(
      `SELECT status, COUNT(*) as count FROM tasks GROUP BY status`
    );
    res.json({
      totalUsers: parseInt(totalUsers.rows[0].count),
      totalProjects: parseInt(totalProjects.rows[0].count),
      totalTasks: parseInt(totalTasks.rows[0].count),
      tasksByStatus: tasksByStatus.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getOverdueStudents = async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email,
        t.id as task_id, t.title as task_title, t.due_date, t.status, t.priority,
        p.name as project_name, p.id as project_id
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      JOIN users u ON t.assigned_to = u.id
      WHERE t.status != 'completed'
        AND t.due_date < CURRENT_DATE
        AND t.assigned_to IS NOT NULL
      ORDER BY u.name, t.due_date ASC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    if (!['admin', 'member'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({ error: 'Cannot change your own role' });
    }
    const { rows } = await db.query(
      'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, role',
      [role, id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete yourself' });
    }
    const { rowCount } = await db.query('DELETE FROM users WHERE id = $1', [id]);
    if (!rowCount) return res.status(404).json({ error: 'User not found' });
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

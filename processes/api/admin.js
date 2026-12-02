// processes/api/admin.js
// Mounted at /api/admin. Every route here requires an admin.
const express = require("express");
const { getDBConnection, ROLES } = require("../../db");
const { requireAdmin } = require("./middleware");

const router = express.Router();

router.use(requireAdmin);

const VALID_STATUSES = ["pending", "approved", "rejected"];

/* ============================================================
   USERS
   ============================================================ */

// GET /api/admin/users
// Lists every registered user with their role (never the password hash).
router.get("/users", async (req, res) => {
    let db;

    try {
        db = await getDBConnection();

        const users = await db.all(
            `SELECT users.id,
                    users.name,
                    users.email,
                    users.created_at,
                    users.role_id,
                    roles.role_name AS role
             FROM users
             JOIN roles ON users.role_id = roles.role_id
             ORDER BY users.role_id DESC, users.email`
        );

        return res.status(200).json(users);
    } catch (error) {
        console.error("Error loading users:", error);
        return res.status(500).json({ error: "Error loading users" });
    } finally {
        if (db) await db.close();
    }
});

// PATCH /api/admin/users/:id/role   body: { "role": "admin" | "user" }
// Promote or demote a user. Admins cannot change their own role.
router.patch("/users/:id/role", async (req, res) => {
    let db;

    try {
        const id = Number(req.params.id);
        const { role } = req.body || {};

        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ error: "Invalid user id" });
        }

        if (role !== "admin" && role !== "user") {
            return res.status(400).json({
                error: "Role must be 'admin' or 'user'"
            });
        }

        if (id === req.session.user.id) {
            return res.status(400).json({
                error: "You cannot change your own role"
            });
        }

        db = await getDBConnection();

        const roleId = role === "admin" ? ROLES.ADMIN : ROLES.USER;

        const result = await db.run(
            "UPDATE users SET role_id = ? WHERE id = ?",
            [roleId, id]
        );

        if (result.changes === 0) {
            return res.status(404).json({ error: "User not found" });
        }

        return res.status(200).json({ id, role });
    } catch (error) {
        console.error("Error updating user role:", error);
        return res.status(500).json({ error: "Error updating user role" });
    } finally {
        if (db) await db.close();
    }
});

/* ============================================================
   EVENTS
   ============================================================ */

// GET /api/admin/events?status=pending&upcoming=true
// status defaults to pending. upcoming=true hides events that already ended.
router.get("/events", async (req, res) => {
    let db;

    try {
        const status = req.query.status || "pending";
        const upcoming = req.query.upcoming === "true";

        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({ error: "Invalid status" });
        }

        let sql = `SELECT events.*,
                          users.email AS submitted_by_email,
                          users.name AS submitted_by_name
                   FROM events
                   LEFT JOIN users ON events.created_by = users.id
                   WHERE events.status = ?`;
        const params = [status];

        if (upcoming) {
            sql += " AND COALESCE(events.end_time, events.start_time) >= ?";
            params.push(new Date().toISOString());
        }

        sql += " ORDER BY events.start_time";

        db = await getDBConnection();

        const events = await db.all(sql, params);

        return res.status(200).json(events);
    } catch (error) {
        console.error("Error loading admin events:", error);
        return res.status(500).json({ error: "Error loading events" });
    } finally {
        if (db) await db.close();
    }
});

// PATCH /api/admin/events/:id/status   body: { "status": "approved" | "rejected" }
router.patch("/events/:id/status", async (req, res) => {
    let db;

    try {
        const id = Number(req.params.id);
        const { status } = req.body || {};

        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ error: "Invalid event id" });
        }

        if (status !== "approved" && status !== "rejected") {
            return res.status(400).json({
                error: "Status must be 'approved' or 'rejected'"
            });
        }

        db = await getDBConnection();

        const result = await db.run(
            `UPDATE events
             SET status = ?, reviewed_by = ?, reviewed_at = ?
             WHERE id = ?`,
            [status, req.session.user.id, new Date().toISOString(), id]
        );

        if (result.changes === 0) {
            return res.status(404).json({ error: "Event not found" });
        }

        return res.status(200).json({ id, status });
    } catch (error) {
        console.error("Error updating event status:", error);
        return res.status(500).json({ error: "Error updating event" });
    } finally {
        if (db) await db.close();
    }
});

// PATCH /api/admin/events/:id
// Edit an event's details. Sets admin_edited = 1 so the hourly feed sync
// will no longer overwrite this event.
router.patch("/events/:id", async (req, res) => {
    let db;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ error: "Invalid event id" });
        }

        const {
            title,
            description,
            start_time,
            end_time,
            location,
            category
        } = req.body || {};

        if (
            typeof title !== "string" || !title.trim() ||
            typeof start_time !== "string" || !start_time.trim() ||
            typeof category !== "string" || !category.trim()
        ) {
            return res.status(400).json({
                error: "Title, start time, and category are required"
            });
        }

        const start = new Date(start_time);
        const end = end_time ? new Date(end_time) : null;

        if (isNaN(start.getTime()) || (end && isNaN(end.getTime()))) {
            return res.status(400).json({
                error: "Invalid event date or time"
            });
        }

        if (end && end <= start) {
            return res.status(400).json({
                error: "End time must be after start time"
            });
        }

        db = await getDBConnection();

        const result = await db.run(
            `UPDATE events
             SET title = ?, description = ?, start_time = ?, end_time = ?,
                 location = ?, category = ?, admin_edited = 1
             WHERE id = ?`,
            [
                title.trim(),
                typeof description === "string" ? description : "",
                start.toISOString(),
                end ? end.toISOString() : null,
                typeof location === "string" ? location : "",
                category.trim(),
                id
            ]
        );

        if (result.changes === 0) {
            return res.status(404).json({ error: "Event not found" });
        }

        return res.status(200).json({ id, message: "Event updated" });
    } catch (error) {
        console.error("Error editing event:", error);
        return res.status(500).json({ error: "Error editing event" });
    } finally {
        if (db) await db.close();
    }
});

module.exports = router;
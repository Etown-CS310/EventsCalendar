// processes/api/middleware.js
const { getDBConnection, ROLES } = require("../../db");

// Looks up the user's role in the database (not the session), so a
// demoted admin loses access immediately.
async function isAdminUser(userId) {
    let db;

    try {
        db = await getDBConnection();

        const row = await db.get(
            "SELECT role_id FROM users WHERE id = ?",
            [userId]
        );

        return !!row && row.role_id === ROLES.ADMIN;
    } finally {
        if (db) await db.close();
    }
}

// Blocks the request unless someone is logged in
function requireLogin(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({ error: "Login required" });
    }

    next();
}

// API version: responds with JSON errors
async function requireAdmin(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({ error: "Login required" });
    }

    let isAdmin = false;

    try {
        isAdmin = await isAdminUser(req.session.user.id);
    } catch (error) {
        console.error("Admin check failed:", error);
        return res.status(500).json({ error: "Unable to verify permissions" });
    }

    if (!isAdmin) {
        return res.status(403).json({ error: "Admins only" });
    }

    next();
}

// Page version: redirects instead of returning JSON.
// Logged out -> login page. Logged in but not an admin -> homepage.
async function requireAdminPage(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.redirect("/login.html");
    }

    let isAdmin = false;

    try {
        isAdmin = await isAdminUser(req.session.user.id);
    } catch (error) {
        console.error("Admin page check failed:", error);
        return res.redirect("/index.html");
    }

    if (!isAdmin) {
        return res.redirect("/index.html");
    }

    next();
}

module.exports = { requireLogin, requireAdmin, requireAdminPage };
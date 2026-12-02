const mysql = require('mysql2/promise');

// Role IDs are fixed so the rest of the code can rely on them.
const ROLES = {
    USER: 1,
    ADMIN: 2
};

// On App Engine DB_NAME is set, so we use MySQL. Locally without it, SQLite.
const USE_MYSQL = !!process.env.DB_NAME;

async function getMySQLConnection() {
    const config = {
        user: process.env.DB_USER,
        password: process.env.DB_PASS || process.env.DB_PASSWORD,
        database: process.env.DB_NAME
    };

    if (process.env.INSTANCE_UNIX_SOCKET) {
        config.socketPath = process.env.INSTANCE_UNIX_SOCKET;
    } else {
        config.host = process.env.DB_HOST || '127.0.0.1';
    }

    const connection = await mysql.createConnection(config);

    return {
        async all(sql, params = []) {
            const [rows] = await connection.execute(sql, params);
            return rows;
        },
        async get(sql, params = []) {
            const [rows] = await connection.execute(sql, params);
            return rows[0];
        },
        async run(sql, params = []) {
            const [result] = await connection.execute(sql, params);
            return {
                lastID: result.insertId,
                changes: result.affectedRows
            };
        },
        async exec(sql) {
            await connection.query(sql);
        },
        async close() {
            await connection.end();
        }
    };
}

async function getSQLiteConnection() {
    const sqlite3 = require('sqlite3');
    const sqlite = require('sqlite');

    const db = await sqlite.open({
        filename: './events.db',
        driver: sqlite3.Database
    });

    await db.exec('PRAGMA foreign_keys = ON');
    return db;
}

async function getDBConnection() {
    return USE_MYSQL ? getMySQLConnection() : getSQLiteConnection();
}

// ---------- SQLite-only helpers (local development) ----------

async function addColumnIfMissing(db, table, column, definition) {
    const columns = await db.all(`PRAGMA table_info(${table})`);

    if (!columns.some(col => col.name === column)) {
        await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        console.log(`Added column ${table}.${column}`);
    }
}

async function tableExists(db, table) {
    const row = await db.get(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        [table]
    );

    return !!row;
}

async function initializeRolesTable(db) {
    await db.exec(`
        CREATE TABLE IF NOT EXISTS roles (
            role_id INTEGER PRIMARY KEY,
            role_name TEXT NOT NULL UNIQUE
        )
    `);

    await db.run(
        'INSERT OR IGNORE INTO roles (role_id, role_name) VALUES (?, ?)',
        [ROLES.USER, 'user']
    );
    await db.run(
        'INSERT OR IGNORE INTO roles (role_id, role_name) VALUES (?, ?)',
        [ROLES.ADMIN, 'admin']
    );
}

async function initializeEventApprovalColumns(db) {
    if (!(await tableExists(db, 'events'))) {
        console.warn('events table not found yet; skipping approval columns');
        return;
    }

    await addColumnIfMissing(db, 'events', 'status', "TEXT NOT NULL DEFAULT 'approved'");
    await addColumnIfMissing(db, 'events', 'created_by', 'INTEGER REFERENCES users(id)');
    await addColumnIfMissing(db, 'events', 'reviewed_by', 'INTEGER REFERENCES users(id)');
    await addColumnIfMissing(db, 'events', 'reviewed_at', 'TEXT');
    await addColumnIfMissing(db, 'events', 'admin_edited', 'INTEGER NOT NULL DEFAULT 0');
}

async function initializeUsersTable() {
    // In MySQL the schema comes from setup.sql, so there is nothing to do.
    if (USE_MYSQL) return;

    const db = await getDBConnection();

    try {
        await initializeRolesTable(db);

        await db.exec(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role_id INTEGER NOT NULL DEFAULT ${ROLES.USER}
                    REFERENCES roles(role_id),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await addColumnIfMissing(db, 'users', 'name', 'TEXT');
        await addColumnIfMissing(
            db, 'users', 'role_id',
            `INTEGER NOT NULL DEFAULT ${ROLES.USER} REFERENCES roles(role_id)`
        );

        await initializeEventApprovalColumns(db);
    } finally {
        await db.close();
    }
}

module.exports = {
    ROLES,
    getDBConnection,
    initializeUsersTable
};
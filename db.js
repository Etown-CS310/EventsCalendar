const mysql = require('mysql2/promise');
const sqlite3 = require('sqlite3');
const sqlite = require('sqlite');

// Role IDs are fixed so the rest of the code can rely on them.
const ROLES = {
    USER: 1,
    ADMIN: 2
};

async function getDBConnection() {
    if (process.env.DB_NAME) {
        const connection = await mysql.createConnection({
            host: process.env.DB_HOST || '127.0.0.1',
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME,
            ...(process.env.INSTANCE_CONNECTION_NAME
                ? { socketPath: '/cloudsql/' + process.env.INSTANCE_CONNECTION_NAME }
                : {})
        });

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

    const db = await sqlite.open({
        filename: './events.db',
        driver: sqlite3.Database
    });

    // SQLite does not enforce foreign keys unless this is turned on
    // for every connection.
    await db.exec('PRAGMA foreign_keys = ON');

    return db;
}

// Adds a column only if it does not already exist, so this is safe to
// run on every server start (and on an existing events.db).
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

// Roles lookup table
async function initializeRolesTable(db) {
    await db.exec(`
        CREATE TABLE IF NOT EXISTS roles (
            role_id INTEGER PRIMARY KEY,
            role_name TEXT NOT NULL UNIQUE
        )
    `);

    // Fixed IDs; INSERT OR IGNORE keeps this safe to re-run
    await db.run(
        'INSERT OR IGNORE INTO roles (role_id, role_name) VALUES (?, ?)',
        [ROLES.USER, 'user']
    );
    await db.run(
        'INSERT OR IGNORE INTO roles (role_id, role_name) VALUES (?, ?)',
        [ROLES.ADMIN, 'admin']
    );
}

// Users table (now with name and role)
async function initializeUsersTable() {
    if (process.env.DB_NAME) {
        const db = await getDBConnection();
        try {
            await db.get('SELECT COUNT(*) AS total FROM roles');
            console.log('MySQL database connected');
        } finally {
            await db.close();
        }
        return;
    }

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

        // Migrate an existing users table created before roles existed.
        // Existing users automatically become regular "user" accounts.
        await addColumnIfMissing(db, 'users', 'name', 'TEXT');
        await addColumnIfMissing(
            db,
            'users',
            'role_id',
            `INTEGER NOT NULL DEFAULT ${ROLES.USER} REFERENCES roles(role_id)`
        );

        await initializeEventApprovalColumns(db);
        await initializeEventImportColumns(db);
    } finally {
        await db.close();
    }
}

// Adds approval tracking to the events table.
// DEFAULT 'approved' means every existing row and every row inserted by
// syncEvents.js / syncAcademic.js stays visible. Only user submissions
// will explicitly set 'pending' (done in the next step).
async function initializeEventApprovalColumns(db) {
    if (!(await tableExists(db, 'events'))) {
        console.warn('events table not found yet; skipping approval columns');
        return;
    }

    await addColumnIfMissing(
        db, 'events', 'status', "TEXT NOT NULL DEFAULT 'approved'"
    );
    await addColumnIfMissing(
        db, 'events', 'created_by', 'INTEGER REFERENCES users(id)'
    );
    await addColumnIfMissing(
        db, 'events', 'reviewed_by', 'INTEGER REFERENCES users(id)'
    );
    await addColumnIfMissing(db, 'events', 'reviewed_at', 'TEXT');
    await addColumnIfMissing(db, 'events', 'admin_edited', 'INTEGER NOT NULL DEFAULT 0');
}
async function initializeEventImportColumns(db) {
    if (!(await tableExists(db, 'events'))) {
        console.warn('events table not found yet; skipping import columns');
        return;
    }

    await addColumnIfMissing(db, 'events', 'source', 'TEXT');
    await addColumnIfMissing(db, 'events', 'source_event_id', 'TEXT');
    await addColumnIfMissing(db, 'events', 'last_synced', 'TEXT');

    await db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_events_source
        ON events(source, source_event_id)
    `);
}
module.exports = {
    ROLES,
    getDBConnection,
    initializeUsersTable
};
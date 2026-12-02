const cheerio = require('cheerio');
const { getDBConnection } = require('./db');

const INVOLVE_URL = 'https://api.presence.io/etown/v1/events';
function cleanDescription(description) {
    if (!description) return '';

    const $ = cheerio.load(description);

    $('script, style').remove();
    $('br').replaceWith(' ');
    $('p, div, li').append(' ');

    return $.root().text().replace(/\s+/g, ' ').trim();
}
function getCategory(organizationName) {
    const organization = (organizationName || '').toLowerCase();

    if (organization.includes('office of student activities')) {
        return 'OSA Activities';
    }

    if (organization.includes('career development')) {
        return 'Career Development';
    }

    if (organization.includes('campus recreation')) {
        return 'Recreation & Wellness';
    }

    if (organization.includes('community and civic engagement')) {
        return 'Community Service';
    }

    if (organization.includes('religious life')) {
        return 'Spiritual Life';
    }

    if (organization.includes('residence life') ||
        organization.endsWith(' hall') ||
        organization === 'ilus') {
        return 'Residence Life';
    }

    return 'Student Activities';
}
async function syncInvolve() {
    console.log('Syncing Etown Involve events...');

    const response = await fetch(INVOLVE_URL);

    if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`);
    }

    const events = await response.json();

    console.log(`Found ${events.length} Involve events`);

    const db = await getDBConnection();

    let imported = 0;
    let updated = 0;
    let skipped = 0;

    try {
        for (const event of events) {
            if (!event.eventNoSqlId || !event.startDateTimeUtc) {
                skipped++;
                continue;
            }

            const title = event.eventName || 'Untitled Event';
            const description = cleanDescription(event.description);
            const start = event.startDateTimeUtc;
            const end = event.endDateTimeUtc || null;
            const location = event.location || '';
            const category = getCategory(event.organizationName);
            const source = 'etown-involve';
            const sourceId = event.eventNoSqlId;

            const existing = await db.get(
                `SELECT id FROM events
                 WHERE source = ? AND source_event_id = ?`,
                [source, sourceId]
            );

            await db.run(
                process.env.DB_NAME
                ? `INSERT INTO events (
                    title, description, start_time, end_time,
                    location, category, source,
                    source_event_id, last_synced
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    title = IF(events.admin_edited = 0, VALUES(title), events.title),
                    description = IF(events.admin_edited = 0, VALUES(description), events.description),
                    start_time = IF(events.admin_edited = 0, VALUES(start_time), events.start_time),
                    end_time = IF(events.admin_edited = 0, VALUES(end_time), events.end_time),
                    location = IF(events.admin_edited = 0, VALUES(location), events.location),
                    category = IF(events.admin_edited = 0, VALUES(category), events.category),
                    last_synced = IF(events.admin_edited = 0, VALUES(last_synced), events.last_synced)`
                : `INSERT INTO events (
                    title, description, start_time, end_time,
                    location, category, source,
                    source_event_id, last_synced
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(source, source_event_id)
                DO UPDATE SET
                    title = excluded.title,
                    description = excluded.description,
                    start_time = excluded.start_time,
                    end_time = excluded.end_time,
                    location = excluded.location,
                    category = excluded.category,
                    last_synced = excluded.last_synced
                    WHERE events.admin_edited = 0`,
                [
                    title,
                    description,
                    start,
                    end,
                    location,
                    category,
                    source,
                    sourceId,
                    new Date().toISOString()
                ]
            );

            if (existing) {
                updated++;
            } else {
                imported++;
            }
        }

        console.log(
            `Etown Involve: Imported ${imported}, Updated ${updated}, Skipped ${skipped}`
        );

    } finally {
        await db.close();
    }
}
module.exports = { syncInvolve };

if (require.main === module) {
    syncInvolve().catch(console.error);
}
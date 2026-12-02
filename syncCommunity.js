const cheerio = require('cheerio');
const { getDBConnection } = require('./db');

const COMMUNITY_URL =
    'https://www.discoverelizabethtown.com/event-list';

async function syncCommunity() {
    console.log('Syncing community events...');

    const response = await fetch(COMMUNITY_URL);

    if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`);
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const cards = $('li[data-hook="events-card"]');

    console.log(`Community event cards found: ${cards.length}`);

    const events = [];

    // Extract information from event cards
    cards.each((index, element) => {
        const card = $(element);
        const href = card.find('[data-hook="title"]').attr('href');

        if (!href) return;

        events.push({
            title: card.find('[data-hook="title"]').text().trim(),
            date: card.find('[data-hook="short-date"]').text().trim(),
            location: card.find('[data-hook="short-location"]').text().trim(),
            url: new URL(href, COMMUNITY_URL).href,
            multipleDates: card.find('[data-hook="ribbon"]')
                .text().includes('Multiple Dates')
        });
    });

    const detailedEvents = [];

    // Retrieve individual event details
    for (const event of events) {
        try {
            const response = await fetch(event.url);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const html = await response.text();
            const detail$ = cheerio.load(html);

            let found = false;

            // Extract structured JSON-LD event data
            detail$('script[type="application/ld+json"]').each((index, element) => {
                let data;

                try {
                    data = JSON.parse(detail$(element).text());
                } catch (error) {
                    return;
                }

                if (data['@type'] === 'Event' && data.startDate) {
                    detailedEvents.push({
                        title: data.name || event.title,
                        description: data.description || '',
                        start_time: data.startDate,
                        end_time: data.endDate || null,
                        location: data.location?.name || event.location,
                        category: 'Community',
                        source: 'community',
                        source_event_id: event.url,
                        multipleDates: event.multipleDates
                    });

                    found = true;
                }
            });

            if (found) {
                console.log(`Retrieved: ${event.title}`);
            } else {
                console.log(`Skipped: ${event.title} - No event data found`);
            }

        } catch (error) {
            console.error(`Failed: ${event.title}`, error.message);
        }
    }

    // Connect to the database
    const db = await getDBConnection();

    let imported = 0;
    let updated = 0;

    try {
        // Insert new events and update existing events
        for (const event of detailedEvents) {
            const existing = await db.get(
                `SELECT id FROM events
                 WHERE source = ? AND source_event_id = ?`,
                [event.source, event.source_event_id]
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
                    event.title,
                    event.description,
                    event.start_time,
                    event.end_time,
                    event.location,
                    event.category,
                    event.source,
                    event.source_event_id,
                    new Date().toISOString()
                ]
            );

            if (existing) {
                updated++;
            } else {
                imported++;
            }
        }

        // Display synchronization summary
        console.log('\n--- Community Event Summary ---');
        console.log(`Event cards found: ${cards.length}`);
        console.log(`Detailed events retrieved: ${detailedEvents.length}`);
        console.log(
            `Recurring event series: ${
                detailedEvents.filter(event => event.multipleDates).length
            }`
        );
        console.log(`Imported: ${imported}`);
        console.log(`Updated: ${updated}`);

    } finally {
        await db.close();
    }

    return detailedEvents;
}

module.exports = { syncCommunity };

if (require.main === module) {
    syncCommunity().catch(console.error);
}
const { syncEvents } = require('./syncEvents');
const { syncAcademic } = require('./syncAcademic');
const { syncInvolve } = require('./syncInvolve');
const { syncCommunity } = require('./syncCommunity');

let syncing = false;

async function syncAll() {
    if (syncing) {
        console.log('Calendar synchronization already running.');
        return;
    }

    syncing = true;

    console.log('\n--- Starting Calendar Synchronization ---');

    const sources = [
        { name: 'Athletics and Cultural Events', sync: syncEvents },
        { name: 'Academic Calendar', sync: syncAcademic },
        { name: 'Etown Involve', sync: syncInvolve },
        { name: 'Community Events', sync: syncCommunity }
    ];

    try {
        for (const source of sources) {
            try {
                console.log(`\nSyncing ${source.name}...`);
                await source.sync();
            } catch (error) {
                console.error(
                    `Failed to sync ${source.name}:`,
                    error.message
                );
            }
        }

        console.log('\n--- Calendar Synchronization Finished ---');

    } finally {
        syncing = false;
    }
}

module.exports = { syncAll };

if (require.main === module) {
    syncAll().catch(console.error);
}
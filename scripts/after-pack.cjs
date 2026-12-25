// Runs when `electron-builder` has put everything together, before it makes the files that are downloaded.
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

/** What tells one package from another, whatever changed in it: the portable version keeps a copy of itself for each. */
module.exports = async ({ appOutDir }) => writeFileSync(join(appOutDir, 'resources', 'build.txt'), Date.now().toString(36));

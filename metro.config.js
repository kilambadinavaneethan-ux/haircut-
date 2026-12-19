const { createMonorepoMetroConfig } = require('./scripts/create-metro-config');

module.exports = createMonorepoMetroConfig(__dirname, __dirname);

const path = require('path');
const { createMonorepoMetroConfig } = require('../../../scripts/create-metro-config');

module.exports = createMonorepoMetroConfig(__dirname, path.resolve(__dirname, '../../..'));

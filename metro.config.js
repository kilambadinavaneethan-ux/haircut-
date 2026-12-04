const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Watch monorepo root and packages
config.watchFolders = [__dirname];

// Resolve node_modules from root
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

// Direct alias for shared monorepo packages
config.resolver.extraNodeModules = {
  '@quickcut/shared': path.resolve(__dirname, 'packages/shared'),
  '@quickcut/ui': path.resolve(__dirname, 'packages/ui')
};

module.exports = config;

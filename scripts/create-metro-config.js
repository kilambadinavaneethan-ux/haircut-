const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

function escapeRegex(value) {
  return value.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&');
}

function buildBlockList(monorepoRoot) {
  const blockedDirs = [
    path.resolve(monorepoRoot, '.system_generated'),
    path.resolve(monorepoRoot, 'supabase'),
    path.resolve(monorepoRoot, 'apps', 'customer', 'dist'),
    path.resolve(monorepoRoot, 'apps', 'customer', 'android'),
    path.resolve(monorepoRoot, 'apps', 'customer', 'ios'),
    path.resolve(monorepoRoot, 'apps', 'staff', 'dist'),
    path.resolve(monorepoRoot, 'apps', 'staff', 'android'),
    path.resolve(monorepoRoot, 'apps', 'staff', 'ios'),
    path.resolve(monorepoRoot, 'apps', 'owner', 'mobile', 'dist'),
    path.resolve(monorepoRoot, 'apps', 'owner', 'mobile', 'android'),
    path.resolve(monorepoRoot, 'apps', 'owner', 'mobile', 'ios'),
    path.resolve(monorepoRoot, 'apps', 'admin', 'mobile', 'dist'),
    path.resolve(monorepoRoot, 'apps', 'admin', 'mobile', 'android'),
    path.resolve(monorepoRoot, 'apps', 'admin', 'mobile', 'ios'),
    path.resolve(monorepoRoot, 'packages', 'shared', 'dist')
  ];

  // Match both Windows (\) and POSIX (/) separators cleanly.
  const patterns = blockedDirs.map(dir => {
    const normalized = escapeRegex(dir).replace(/\\\\/g, '[\\\\/]').replace(/\//g, '[\\\\/]');
    return new RegExp(`^${normalized}(?:[\\\\/].*)?$`);
  });

  return patterns;
}

/**
 * Shared Metro config factory for the Trimmly monorepo.
 * Guarantees that both the root common launcher and every standalone mobile app:
 *  - watch the same monorepo root (excluding native build folders & stale dist exports),
 *  - resolve @quickcut/shared and @quickcut/ui directly from live TypeScript source,
 *  - deduplicate React, React Native, and safe-area-context to root node_modules.
 */
function createMonorepoMetroConfig(projectRoot, monorepoRoot) {
  const config = getDefaultConfig(projectRoot);

  const watchFolders = new Set([...(config.watchFolders || []), monorepoRoot]);
  config.watchFolders = Array.from(watchFolders);

  const nodeModulesPaths = new Set([
    path.resolve(projectRoot, 'node_modules'),
    path.resolve(monorepoRoot, 'node_modules')
  ]);
  config.resolver.nodeModulesPaths = Array.from(nodeModulesPaths);

  const sharedEntry = path.resolve(monorepoRoot, 'packages', 'shared', 'src', 'index.ts');
  const uiEntry = path.resolve(monorepoRoot, 'packages', 'ui', 'src', 'index.ts');

  const singletonModules = {
    react: path.resolve(monorepoRoot, 'node_modules', 'react'),
    'react-native': path.resolve(monorepoRoot, 'node_modules', 'react-native'),
    'react-native-safe-area-context': path.resolve(
      monorepoRoot,
      'node_modules',
      'react-native-safe-area-context'
    )
  };

  config.resolver.extraNodeModules = {
    ...(config.resolver.extraNodeModules || {}),
    '@quickcut/shared': path.resolve(monorepoRoot, 'packages', 'shared', 'src'),
    '@quickcut/ui': path.resolve(monorepoRoot, 'packages', 'ui', 'src'),
    ...singletonModules
  };

  const existingBlockList = config.resolver.blockList;
  const normalizedExisting = Array.isArray(existingBlockList)
    ? existingBlockList
    : existingBlockList
      ? [existingBlockList]
      : [];
  config.resolver.blockList = [...normalizedExisting, ...buildBlockList(monorepoRoot)];

  const upstreamResolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (moduleName === '@quickcut/shared') {
      return { type: 'sourceFile', filePath: sharedEntry };
    }
    if (moduleName === '@quickcut/ui') {
      return { type: 'sourceFile', filePath: uiEntry };
    }
    if (upstreamResolveRequest) {
      return upstreamResolveRequest(context, moduleName, platform);
    }
    return context.resolveRequest(context, moduleName, platform);
  };

  return config;
}

module.exports = { createMonorepoMetroConfig };

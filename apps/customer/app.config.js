const base = require('./app.json').expo;

const rawEnv = (
  process.env.EXPO_PUBLIC_APP_ENV ||
  process.env.APP_ENV ||
  'development'
).toLowerCase();
const env =
  rawEnv === 'production' || rawEnv === 'prod'
    ? 'production'
    : rawEnv === 'staging' || rawEnv === 'stage' || rawEnv === 'beta'
      ? 'staging'
      : 'development';

const suffix = env === 'production' ? '' : env === 'staging' ? '.staging' : '.dev';
const nameSuffix = env === 'production' ? '' : env === 'staging' ? ' Beta' : ' Dev';
const schemeSuffix = env === 'production' ? '' : env === 'staging' ? '-staging' : '-dev';

module.exports = {
  expo: {
    ...base,
    name: `${base.name}${nameSuffix}`,
    scheme: `${base.scheme}${schemeSuffix}`,
    android: {
      ...base.android,
      package: `${base.android.package}${suffix}`
    },
    runtimeVersion: {
      policy: 'appVersion'
    },
    extra: {
      ...(base.extra || {}),
      appEnv: env,
      eas: { ...(base.extra?.eas || {}) }
    },
    updates: {
      ...(base.updates || {}),
      channel: env
    }
  }
};

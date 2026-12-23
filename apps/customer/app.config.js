const base = require('./app.json').expo;

const rawEnv = (process.env.EXPO_PUBLIC_APP_ENV || process.env.APP_ENV || 'development').toLowerCase();
const env = rawEnv === 'production' || rawEnv === 'prod' ? 'production' : 'development';

const suffix = env === 'production' ? '' : '.dev';
const nameSuffix = env === 'production' ? '' : ' Dev';
const schemeSuffix = env === 'production' ? '' : '-dev';

module.exports = {
  expo: {
    ...base,
    name: `${base.name}${nameSuffix}`,
    scheme: `${base.scheme}${schemeSuffix}`,
    android: {
      ...base.android,
      package: `${base.android.package}${suffix}`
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

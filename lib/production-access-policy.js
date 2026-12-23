import { appEnvironment } from './app-environment.js';

const FULL_GIT_SHA = /^[0-9a-f]{40}$/;

function evaluateProductionApplicationAccess(env = process.env) {
  if (env.PRODUCTION_APPLICATION_ACCESS_ENABLED !== 'true') {
    return {
      ok: false,
      status: 503,
      error: 'PRODUCTION_APPLICATION_ACCESS_DISABLED',
    };
  }

  const environment = appEnvironment(env);
  if (environment === null) return { ok: false, status: 503, error: 'APP_ENV_INVALID' };

  // Exact-SHA authorization is the Production deployment boundary.
  if (environment === 'preview') return { ok: true };

  const authorizedSha = env.PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA;
  const runtimeSha = env.RAILWAY_GIT_COMMIT_SHA;

  if (!FULL_GIT_SHA.test(authorizedSha ?? '') || !FULL_GIT_SHA.test(runtimeSha ?? '')) {
    return {
      ok: false,
      status: 503,
      error: 'PRODUCTION_APPLICATION_ACCESS_SHA_UNVERIFIED',
    };
  }

  if (runtimeSha !== authorizedSha) {
    return {
      ok: false,
      status: 503,
      error: 'PRODUCTION_APPLICATION_ACCESS_SHA_UNAUTHORIZED',
    };
  }

  return { ok: true };
}

export function productionApplicationAccessEnabled(env = process.env) {
  return evaluateProductionApplicationAccess(env).ok;
}

export function requireProductionApplicationAccess(env = process.env) {
  return evaluateProductionApplicationAccess(env);
}

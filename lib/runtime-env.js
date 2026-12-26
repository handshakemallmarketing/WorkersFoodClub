// Maps the Railway deployment settings onto the variable names the handlers already read.
//
// Handlers decide preview-versus-production behaviour from VERCEL_ENV (and the exact-commit gate from
// VERCEL_GIT_COMMIT_SHA). Those names are kept so the policy code and its tests do not change, but nothing
// here depends on Vercel: they are derived from APP_ENV and Railway's own variables when the server starts.
//
//   APP_ENV=production                    -> VERCEL_ENV=production
//   APP_ENV=test | preview | staging      -> VERCEL_ENV=preview
//   APP_ENV=development                   -> VERCEL_ENV=development
//   anything else, or unset               -> VERCEL_ENV removed (treated as local; preview-only features stay off)
const ENVIRONMENTS = { production: 'production', preview: 'preview', test: 'preview', staging: 'preview', development: 'development' };

export function applyRuntimeEnvironment(env = process.env) {
  const mapped = ENVIRONMENTS[String(env.APP_ENV || '').trim().toLowerCase()];
  if (mapped) env.VERCEL_ENV = mapped; else delete env.VERCEL_ENV;
  if (env.RAILWAY_GIT_COMMIT_SHA) env.VERCEL_GIT_COMMIT_SHA = env.RAILWAY_GIT_COMMIT_SHA;
  else delete env.VERCEL_GIT_COMMIT_SHA;
  // Reported by /api/build-info.
  if (env.RAILWAY_PUBLIC_DOMAIN) env.VERCEL_URL = env.RAILWAY_PUBLIC_DOMAIN; else delete env.VERCEL_URL;
  if (env.RAILWAY_DEPLOYMENT_ID) env.VERCEL_DEPLOYMENT_ID = env.RAILWAY_DEPLOYMENT_ID; else delete env.VERCEL_DEPLOYMENT_ID;
  if (env.RAILWAY_GIT_BRANCH) env.VERCEL_GIT_COMMIT_REF = env.RAILWAY_GIT_BRANCH; else delete env.VERCEL_GIT_COMMIT_REF;
  return mapped || null;
}

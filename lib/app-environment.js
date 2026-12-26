/** The one reader of APP_ENV. Only the two exact values are recognised; anything else is locked. */
export function appEnvironment(env = process.env) {
  return env.APP_ENV === 'production' || env.APP_ENV === 'preview' ? env.APP_ENV : null;
}

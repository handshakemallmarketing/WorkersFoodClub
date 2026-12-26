import { appEnvironment } from './app-environment.js';
import { normalizeEnrollmentContact } from './enrollment-verification.js';

export const GENERIC_REPLY = Object.freeze({ ok: true, message: 'Thanks, we have your answer. If the number is valid, a code has been sent.' });
export const RETENTION_DAYS = Object.freeze({ unverified: 30, verified: 365 });
const OFFER_ID = /^[A-Za-z0-9:_-]{1,120}$/;
const fail = code => Object.assign(new Error(code), { code });

/** Only a preview deployment accepts writes by default; production (or an unrecognised APP_ENV) stays off until the owner sets OFFER_INTENT_WRITES_ENABLED=true. */
export function writesEnabled(env = process.env) {
  return appEnvironment(env) === 'preview' || env.OFFER_INTENT_WRITES_ENABLED === 'true';
}

export function validateOfferId(value) {
  if (typeof value !== 'string' || !OFFER_ID.test(value)) throw fail('OFFER_ID_INVALID');
  return value;
}

export function validateQuantity(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) throw fail('QUANTITY_INVALID');
  return n;
}

/** Guest answers need a name and a phone. Throws an Error with .code; nothing here touches the database. */
export function validateGuestAnswer(body, env = process.env) {
  const offerId = validateOfferId(body?.offerId);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) throw fail('NAME_REQUIRED');
  let phoneNormalized;
  try { phoneNormalized = normalizeEnrollmentContact('PHONE', body?.phone, env).normalized; }
  catch { throw fail('PHONE_INVALID'); }
  return { offerId, name, phoneNormalized, quantity: validateQuantity(body?.quantity) };
}

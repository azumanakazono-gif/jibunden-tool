export const DB_NAME = 'jibunden_interview';
export const DB_ROLE = 'jibunden_hearing_runtime';

export function hearingDatabaseEnabled(env = process.env) {
  return env.VERCEL_ENV === 'production' && env.JIBUNDEN_HEARING_DATABASE === 'enforce';
}

export function trustedRequest(req, env = process.env) {
  const raw = env.JIBUNDEN_HEARING_ORIGIN;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.origin === raw && url.host === req.headers.host &&
      (req.method === 'GET' || req.headers.origin === raw);
  } catch { return false; }
}

const { origin } = require('./model');
const base = '/api/mobile';

async function call(path, body, method = body ? 'POST' : 'GET') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), body ? 60000 : 22000);
  try {
    const r = await fetch(origin + path, {
      method,
      credentials: 'include',
      body,
      signal: controller.signal,
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data) {
      const message =
        r.status === 413
          ? 'Choose a smaller file (under 4 MB).'
          : data?.error ||
            'JK Stream could not complete this request. Try again.';
      const error = new Error(message);
      error.status = r.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.status) throw error;
    throw new Error(
      error.name === 'AbortError'
        ? 'The request timed out. Please retry.'
        : 'Could not reach JK Stream. Check your connection and try again.',
    );
  } finally {
    clearTimeout(timer);
  }
}

let inFlight;
function session() {
  if (!inFlight)
    inFlight = call(base + '/session').finally(() => {
      inFlight = null;
    });
  return inFlight;
}
async function submit(action, fields, csrf) {
  const body = new FormData();
  body.append('csrf_token', csrf);
  for (const [k, v] of Object.entries(fields)) body.append(k, String(v));
  return call(base + '/' + action, body);
}
async function account(action, fields = {}) {
  // Get a fresh form token tied to the app's HTTP-only session cookie.
  const before = await session();
  const result = await submit(action, fields, before.csrf_token);
  const after = await session();
  if (action === 'logout') {
    if (after.username !== null)
      throw Error('Could not confirm sign-out. Please retry.');
    return after;
  }
  if (!result.username || after.username !== result.username)
    throw Error('Sign-in could not be confirmed. Please retry.');
  return after;
}
function publish(state, fields) {
  return submit(
    'jobs',
    { ...fields, submission_id: state.submission_id },
    state.csrf_token,
  );
}
function upload(asset, cv) {
  const body = new FormData();
  body.append(cv ? 'resume' : 'file', {
    uri: asset.uri,
    name: asset.name,
    type: asset.mimeType || 'application/octet-stream',
  });
  return call(cv ? base + '/resume' : '/ocrchatmodel', body);
}
function localId(url) {
  if (typeof url !== 'string' || !url.startsWith(origin + '/job-posting?'))
    return null;
  const id = new URL(url).searchParams.get('listing');
  return /^[1-9]\d{0,9}$/.test(id) ? id : null;
}
function publicUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return false;
  try {
    const u = new URL(url);
    return (
      !u.username &&
      !u.password &&
      u.protocol === 'https:' &&
      !!u.hostname &&
      u.origin !== origin
    );
  } catch {
    return false;
  }
}
function isNotice(url) {
  return (
    publicUrl(url) &&
    /(?:\.pdf|\/Downloader\d*\.ashx)$/i.test(new URL(url).pathname)
  );
}
module.exports = {
  isNotice,
  session,
  account,
  publish,
  upload,
  localId,
  publicUrl,
  listing: (id) => call(base + '/jobs/' + id),
};

const { origin } = require('./model');
const base = '/api/mobile';
const postingPrice = 99;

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
function payment(state, ref, action, receipt = {}) {
  const fields =
    action === 'verify'
      ? {
          razorpay_payment_id: receipt.razorpay_payment_id || '',
          razorpay_order_id: receipt.razorpay_order_id || '',
          razorpay_signature: receipt.razorpay_signature || '',
        }
      : {};
  return submit('postings/' + ref + '/' + action, fields, state.csrf_token);
}
// Only a server-confirmed listing can reach the success screen.
async function checkout(state, draft, open) {
  if (!state.username || draft.price !== postingPrice)
    throw Error(
      'Sign in and reopen the listing to confirm the ₹99 posting fee.',
    );
  const start = await payment(state, draft.ref, 'start');
  if (!start.gateway || start.state === 'published') return start;
  if (
    start.gateway.currency !== 'INR' ||
    start.gateway.amount !== postingPrice * 100
  )
    throw Error(
      'Checkout stopped because the amount does not match the ₹99 posting fee.',
    );
  let receipt;
  try {
    receipt = await open(start.gateway);
  } catch {
    return payment(state, draft.ref, 'check');
  }
  return payment(state, draft.ref, 'verify', receipt);
}
const resumeTypes = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};
function readableUpload(status, body, cv) {
  if (status === 413) throw Error('Choose a smaller file (under 4 MB).');
  if (status === 408 || status === 504)
    throw Error('Analysis timed out. Please retry.');
  if (status === 429)
    throw Error('The service is busy. Wait a moment and retry.');
  if (status >= 500)
    throw Error(
      'JK Stream could not process the document. Please retry in a moment.',
    );
  let report;
  try {
    report = JSON.parse(body);
  } catch {
    throw Error('Unexpected reply from JK Stream. Please retry.');
  }
  if (status < 200 || status >= 300 || report?.error)
    throw Error(report?.error || 'Choose a supported document and try again.');
  if (
    cv
      ? !Number.isFinite(report?.score) ||
        !['skills', 'experience', 'matches'].every((k) =>
          Array.isArray(report[k]),
        )
      : typeof report?.text !== 'string'
  )
    throw Error('JK Stream returned an incomplete report. Please retry.');
  return report;
}
// Use Expo's native multipart sender. The React Native fetch bridge can reject
// picker file parts on Android before any HTTP request reaches the server.
async function upload(asset, cv, fs = require('expo-file-system')) {
  const { File, Paths, UploadType } = fs;
  let file, temporary;
  const unavailable =
    'This file is no longer readable. Please choose it again.';
  try {
    file = new File(asset.uri);
  } catch {
    throw Error(unavailable);
  }
  if (!file.exists) throw Error(unavailable);
  if (!file.size) throw Error('This file is empty. Choose another file.');
  if (file.size > 4000000) throw Error('Choose a smaller file (under 4 MB).');
  const extension = /\.([a-z0-9]+)$/i.exec(asset.name || '')?.[1].toLowerCase();
  const type =
    Object.keys(resumeTypes).find((k) => k === extension) ||
    Object.keys(resumeTypes).find((k) => resumeTypes[k] === asset.mimeType);
  if (cv && !type) throw Error('Please choose a PDF, DOCX or TXT file.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);
  let response;
  try {
    // Some providers return an extensionless cache file. Keep the format in
    // the multipart filename without renaming the user's original document.
    if (type && !file.name.toLowerCase().endsWith('.' + type)) {
      temporary = new File(
        Paths.cache,
        'jk-upload-' +
          Date.now() +
          '-' +
          Math.random().toString(36).slice(2) +
          '.' +
          type,
      );
      await file.copy(temporary);
      file = temporary;
    }
    response = await file.upload(
      origin + (cv ? base + '/resume' : '/ocrchatmodel'),
      {
        uploadType: UploadType.MULTIPART,
        httpMethod: 'POST',
        fieldName: cv ? 'resume' : 'file',
        mimeType:
          resumeTypes[type] || asset.mimeType || 'application/octet-stream',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      },
    );
  } catch (e) {
    if (controller.signal.aborted || /timeout|timed out/i.test(e.message))
      throw Error('Analysis timed out. Please retry.');
    if (
      /no such file|not found|read file|permission|accessible|file does not exist/i.test(
        e.message,
      )
    )
      throw Error(unavailable);
    throw Error('Upload failed. Tap retry or choose a local copy of the file.');
  } finally {
    clearTimeout(timer);
    try {
      if (temporary?.exists) temporary.delete();
    } catch {}
  }
  return readableUpload(response.status, response.body, cv);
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
  postingPrice,
  isNotice,
  session,
  account,
  publish,
  payment,
  checkout,
  upload,
  localId,
  publicUrl,
  listing: (id) => call(base + '/jobs/' + id),
};

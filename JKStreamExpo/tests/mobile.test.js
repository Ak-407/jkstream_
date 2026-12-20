const test = require('node:test');
const assert = require('node:assert/strict');
const { origin } = require('../model');
const api = require('../mobileApi');
const fs = require('node:fs');

test('local listings and official PDFs have dedicated routes', () => {
  assert.equal(api.localId(origin + '/job-posting?listing=12#job-12'), '12');
  assert.equal(api.localId('https://other.test/job-posting?listing=12'), null);
  assert.equal(api.localId(origin + '/job-posting?listing=0'), null);
  assert.equal(api.publicUrl('https://www.freejobalert.com/jobs/12'), true);
  for (const url of [
    null,
    origin + '/login',
    'javascript:alert(1)',
    'mailto:info@example.org',
    'http://plain.test',
    'intent://external',
    'https://name@other.test',
  ])
    assert.equal(api.publicUrl(url), false);
  assert.ok(api.isNotice('https://jkpsc.nic.in/notice.PDF?data=1'));
  assert.ok(api.isNotice('https://jkssb.nic.in/Downloader2.ashx?file=1'));
  assert.equal(api.isNotice('https://jkpsc.nic.in/index'), false);
});

test('all main actions avoid the system browser', () => {
  for (const file of ['App.js', 'screens.js', 'mobileApi.js']) {
    const text = fs.readFileSync(require.resolve('../' + file), 'utf8');
    assert.doesNotMatch(
      text,
      /expo-web-browser|openBrowserAsync|Linking\.openURL|openAuthSessionAsync/,
    );
  }
});

function server(t, responses) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push({ url, ...options });
    const [status, data] = responses.shift();
    return Response.json(data, { status });
  });
  return calls;
}
test('sign in verifies the new session and sends credentials only in the POST body', async (t) => {
  const state = { username: 'example', csrf_token: 'after' };
  const calls = server(t, [
    [200, { csrf_token: 'before' }],
    [200, state],
    [200, state],
  ]);
  assert.deepEqual(
    await api.account('login', {
      username: 'example',
      password: 'test-password',
    }),
    state,
  );
  assert.deepEqual(
    calls.map((x) => x.url),
    ['session', 'login', 'session'].map(
      (name) => origin + '/api/mobile/' + name,
    ),
  );
  assert.ok(calls.every((x) => x.credentials === 'include'));
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].body.get('csrf_token'), 'before');
  assert.equal(calls[1].body.get('password'), 'test-password');
});
test('failure to persist or clear a session is reported', async (t) => {
  const user = { username: 'member', csrf_token: 'a' },
    guest = { username: null, csrf_token: 'b' };
  server(t, [
    [200, guest],
    [200, user],
    [200, guest],
    [200, user],
    [200, guest],
    [200, user],
  ]);
  await assert.rejects(api.account('register', {}), /Sign-in/);
  await assert.rejects(api.account('logout'), /sign-out/);
});
test('unauthorized posting preserves the API status and uses a submission ID', async (t) => {
  const calls = server(t, [[401, { error: 'Please sign in.' }]]);
  await assert.rejects(
    api.publish({ submission_id: 'id', csrf_token: 'token' }, { title: 'Job' }),
    { message: 'Please sign in.', status: 401 },
  );
  assert.equal(calls[0].body.get('submission_id'), 'id');
});

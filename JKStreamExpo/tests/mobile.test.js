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
test('posting passes the signed checkout receipt to JK Stream and ignores client claims', async (t) => {
  const state = { csrf_token: 'token', username: 'employer' },
    draft = { ref: 'draft123', price: 99 };
  const calls = server(t, [
    [
      200,
      { gateway: { order_id: 'order_abc', amount: 9900, currency: 'INR' } },
    ],
    [200, { state: 'pending' }],
  ]);
  const result = await api.checkout(state, draft, async ({ order_id }) => ({
    razorpay_order_id: order_id,
    razorpay_payment_id: 'pay_xyz',
    razorpay_signature: 'sig',
    state: 'published',
    price: 1,
  }));
  assert.equal(result.state, 'pending');
  assert.ok(calls[1].url.endsWith('/postings/draft123/verify'));
  assert.equal(calls[1].body.get('razorpay_order_id'), 'order_abc');
  assert.equal(calls[1].body.get('csrf_token'), 'token');
  assert.equal(calls[1].body.has('price'), false);
});
test('cancelled checkout checks for delayed capture and a paid order never opens twice', async (t) => {
  const paid = { state: 'published', id: 16 };
  const calls = server(t, [
    [200, { gateway: { amount: 9900, currency: 'INR' } }],
    [200, paid],
    [200, paid],
  ]);
  let attempts = 0;
  const open = async () => {
    attempts++;
    throw Error('Closed');
  };
  for (let i = 0; i < 2; i++)
    assert.deepEqual(
      await api.checkout(
        { csrf_token: 'test', username: 'employer' },
        { ref: 'abc', price: 99 },
        open,
      ),
      paid,
    );
  assert.ok(calls[1].url.endsWith('/check'));
  assert.equal(attempts, 1);
});

test('only a signed-in employer can start a ₹99 checkout and an incorrect gateway amount never opens', async (t) => {
  const calls = server(t, [
    [200, { gateway: { currency: 'INR', amount: 100 } }],
  ]);
  const open = () => assert.fail('wrong amount reached the payment screen');
  const draft = { ref: 'abc', price: 99 };
  await assert.rejects(api.checkout({}, draft, open), /Sign in/);
  assert.equal(calls.length, 0);
  await assert.rejects(
    api.checkout({ username: 'employer', csrf_token: 'token' }, draft, open),
    /does not match/,
  );
  assert.equal(calls.length, 1);
});
test('a job draft has no client price or plan selection and does not initiate payment', async (t) => {
  const calls = server(t, [[202, { state: 'draft', price: 99 }]]);
  const draft = await api.publish(
    { submission_id: 'id', csrf_token: 'token' },
    { title: 'Staff Nurse' },
  );
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/api/mobile/jobs'));
  for (const k of ['amount', 'price', 'plan'])
    assert.equal(calls[0].body.has(k), false);
  assert.equal(draft.price, 99);
});

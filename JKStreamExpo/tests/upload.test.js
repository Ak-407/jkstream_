const test = require('node:test');
const assert = require('node:assert/strict');
const { origin } = require('../model');
const { upload } = require('../mobileApi');
const cv = {
  name: 'Resume Sample.PDF',
  uri: 'file:///cache/document.pdf',
  mimeType: 'application/octet-stream',
};
const report = { score: 75, skills: ['SQL'], experience: [], matches: [] };
function native(handler, info = {}) {
  return {
    UploadType: { MULTIPART: 1 },
    File: class {
      constructor(uri) {
        assert.equal(uri, cv.uri);
        Object.assign(
          this,
          { exists: true, size: 2600, name: 'document.pdf' },
          info,
        );
      }
      upload(...args) {
        return handler(...args);
      }
    },
  };
}
test('upload uses Expo multipart file with PDF MIME and expected field', async () => {
  const fs = native((url, options) => {
    assert.equal(url, origin + '/api/mobile/resume');
    assert.equal(options.uploadType, 1);
    assert.equal(options.fieldName, 'resume');
    assert.equal(options.mimeType, 'application/pdf');
    assert.equal(options.headers['Content-Type'], undefined);
    return { status: 200, body: JSON.stringify(report) };
  });
  assert.deepEqual(await upload(cv, true, fs), report);
});
test('exam notices use the file field and return text', async () => {
  const fs = native((url, options) => {
    assert.equal(url, origin + '/ocrchatmodel');
    assert.equal(options.fieldName, 'file');
    return { status: 200, body: '{"text":"Exam date"}' };
  });
  assert.equal((await upload(cv, false, fs)).text, 'Exam date');
});
test('expired, empty and oversized files do not make a request', async () => {
  for (const [info, re] of [
    [{ exists: false }, /readable/],
    [{ size: 0 }, /empty/],
    [{ size: 5000000 }, /smaller/],
  ]) {
    await assert.rejects(
      upload(
        cv,
        true,
        native(() => assert.fail(), info),
      ),
      re,
    );
  }
});
test('separate errors for document validation, upload and analysis', async () => {
  for (const [status, body, re] of [
    [400, '{"error":"Text required"}', /Text required/],
    [413, '', /smaller/],
    [504, '', /timed out/],
    [500, 'html', /process/],
    [200, '{}', /incomplete/],
  ]) {
    await assert.rejects(
      upload(
        cv,
        true,
        native(() => ({ status, body })),
      ),
      re,
    );
  }
  await assert.rejects(
    upload(
      cv,
      true,
      native(() => {
        throw Error('timeout');
      }),
    ),
    /timed out/,
  );
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const preview = require('../preview.generated');

test('the extra Preview tab bundles its demo locally', () => {
  const app = fs.readFileSync(require.resolve('../App.js'), 'utf8');
  assert.match(app, /Preview: 'layers'/);
  assert.match(preview, /id="career-preview"/);
  assert.match(preview, /default-src 'none'/);
  assert.doesNotMatch(
    preview,
    /<script[^>]+src=|fetch\(|XMLHttpRequest|\/api\//,
  );
  assert.equal(preview.split('@@PICKS@@').length, 2);
  for (const feature of [
    'My picks',
    'Application tracker',
    'Employer dashboard',
    'Admin overview',
    'Daily current affairs',
  ]) {
    assert.ok(preview.includes(feature));
  }
});

test('only selected feature IDs are sent for persistence', () => {
  const js = fs.readFileSync(require.resolve('../preview/preview.js'), 'utf8');
  const writes = js.match(/tell\(['"]save['"][^\n]+/g);
  assert.equal(writes.length, 1);
  assert.ok(writes[0].includes('[...picks]'));
  assert.doesNotMatch(js, /sessionStorage|indexedDB|document\.cookie/);
});

// Keep PDF rendering local. Metro loads this generated HTML as a string.
const fs = require('node:fs');
const scripts = ['pdf.worker', 'pdf'].map((name) => {
  const file = require.resolve('pdfjs-dist/legacy/build/' + name + '.min.mjs');
  const js = fs.readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script type="module">' + js + '\n</script>';
});
const html = fs
  .readFileSync('reader.html', 'utf8')
  .replace('<!-- local modules -->', () => scripts.join('\n'));
const pieces = html.match(/[\s\S]{1,45000}/gu);
fs.writeFileSync(
  'reader.generated.js',
  'module.exports = ' + JSON.stringify(pieces) + ".join('');\n",
);

// Bundle the same sandbox used by the website. No live scripts or network access.
const asset = (name) => fs.readFileSync('preview/' + name, 'utf8');
const preview = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">`,
  '<style>body{margin:0;background:#f6f9f6}body:has(dialog[open]){overflow:hidden}',
  asset('preview.css'),
  '</style></head><body><div id="career-preview"></div>',
  '<script>window.initialPreviewPicks=@@PICKS@@;</script>',
  ...['qrcode.js', 'preview.js'].map(
    (name) =>
      '<script>' +
      asset(name).replace(/<\/script/gi, '<\\/script') +
      '\n</script>',
  ),
  '</body></html>',
].join('\n');
fs.writeFileSync(
  'preview.generated.js',
  'module.exports = ' +
    JSON.stringify(preview.match(/[\s\S]{1,45000}/gu)) +
    ".join('');\n",
);

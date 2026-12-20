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

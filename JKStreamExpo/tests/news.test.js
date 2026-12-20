const test = require('node:test');
const assert = require('node:assert/strict');
const { getRows, filter, origin } = require('../model');
const view = (data, q = '') => filter(getRows(data, 'news'), q);
const article = {
  title: 'Kashmir report',
  link: 'https://www.greaterkashmir.com/news/story',
  image_url: '//th.bing.com/th?id=123',
};
test('syndicated news, JKAlerts and JKAdworld photos survive normalization, search and saved items', () => {
  const stories = view({
    news2: [
      {
        title: 'Notice',
        link: 'https://jkalerts.com/abc',
        image_url: 'https://jkalerts.com/image.jpg',
        thumbnail: '/static/feed-thumbs/pic.webp',
      },
    ],
    news: [article],
    gknews: [
      {
        gktitle: 'Hiring',
        gklink_url: 'https://jkadworld.com/story',
        gkimage_url: 'https://jkadworld.com/hiring.jpg',
      },
    ],
  });
  assert.equal(stories.length, 3);
  assert.equal(stories[0].thumb, origin + '/static/feed-thumbs/pic.webp');
  assert.equal(stories[1].photo, 'https://th.bing.com/th?id=123');
  assert.equal(stories[2].photo, 'https://jkadworld.com/hiring.jpg');
  assert.equal(
    filter(JSON.parse(JSON.stringify(stories)), 'greaterkashmir').length,
    1,
  );
  assert.equal(
    filter([{ url: article.link, tag: 'Government' }], '').length,
    0,
  );
});
test('merge duplicates and never replace a genuine photo with a blank pixel', () => {
  const rows = view({
    news: [
      { ...article, image_url: 'data:image/gif;base64,placeholder' },
      article,
      { ...article, image_url: '/static/m.png' },
    ],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].photo, 'https://th.bing.com/th?id=123');
  assert.equal(
    view({ news: [{ ...article, image_url: '/static/m.png' }] })[0].photo,
    '',
  );
});
test('reject local and malformed news links and untrusted images', () => {
  for (const link of [
    'file:///test',
    'https://127.0.0.1/example',
    'javascript:bad',
    'https://other@example.com',
    'https://localhost/x',
    'https://a.local/x',
  ]) {
    assert.equal(view({ news: [{ ...article, link }] }).length, 0);
  }
  assert.equal(
    view({
      news: [
        { ...article, image_url: 'https://jkalerts.com.example.org/post.png' },
      ],
    })[0].photo,
    '',
  );
});

const origin = 'https://jkstream.vercel.app';
const day = 86400000;
const today = () => Math.floor((Date.now() + 19800000) / day) * day;
function stamp(value) {
  const parts = /^(\d\d)-(\d\d)-(\d{4})$/.exec(value);
  return parts ? Date.UTC(+parts[3], parts[2] - 1, +parts[1]) : 0;
}
const trusted = (url) =>
  /^https:\/\/(?:[a-z0-9-]+\.)*(jkalerts\.com|freejobalert\.com|jkadworld\.com|jkssb\.nic\.in|jkpsc\.nic\.in|jkstream\.vercel\.app)\//i.test(
    url,
  );
// Job sources stay allowlisted. News also carries syndicated articles from
// publishers outside that list. Only accept public, HTTPS article links.
function newsUrl(value) {
  if (typeof value !== 'string' || !/^(?:https?:)?\/\//i.test(value)) return '';
  try {
    const u = new URL(value.replace(/^(?:http:)?\/\//i, 'https://'));
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname) ||
      /\.(?:local|internal|localhost|home|lan|invalid)$/i.test(u.hostname)
    )
      return '';
    return u.href;
  } catch {
    return '';
  }
}

function storyPhoto(value) {
  if (!value || typeof value !== 'string') return '';
  const url = newsUrl(
    value.startsWith('/static/feed-thumbs/') ? origin + value : value,
  );
  if (!url) return '';
  const { hostname, pathname } = new URL(url);
  if (
    !/(^|\.)(jkadworld\.com|jkalerts\.com|bing\.com|wp\.com)$/i.test(
      hostname,
    ) &&
    !url.startsWith(origin + '/static/feed-thumbs/')
  )
    return '';
  return /(?:spacer|blank|placeholder|transparent)\.(?:gif|png|webp)$/i.test(
    pathname,
  )
    ? ''
    : url;
}
function newsRows(data) {
  const streams = ['news2', 'news', 'gknews'].map((key) => data[key] || []);
  const unique = new Map();
  // Interleave the three sections so no publisher is buried at the end.
  for (let i = 0; i < Math.max(...streams.map((x) => x.length)); i++) {
    for (const source of streams) {
      const item = source[i];
      if (!item) continue;
      const url = [item.read_more_url, item.link, item.gklink_url]
        .map(newsUrl)
        .find(Boolean);
      const title = (item.title || item.gktitle || '').trim();
      if (!url || !title || url.startsWith(origin + '/')) continue;
      const org = new URL(url).hostname.replace(/^www\./, '');
      const photo = storyPhoto(item.image_url) || storyPhoto(item.gkimage_url);
      const thumb = storyPhoto(item.thumbnail);
      const current = unique.get(url);
      if (current) {
        current.photo ||= photo;
        current.thumb ||= thumb;
        continue;
      }
      unique.set(url, {
        title,
        url,
        photo,
        thumb,
        org,
        tag: 'News',
        date: item.date || item.time,
        desc: (item.desc || item.gkdescription || item.content || '')
          .replace(/(?:read more|continue reading)\s*$/i, '')
          .trim()
          .slice(0, 200),
      });
    }
  }
  return [...unique.values()];
}
function getRows(data, category) {
  if (['All jobs', 'Local', 'Government', 'Closing soon'].includes(category)) {
    const local = (data['community-jobs'] || []).map((j) => ({
      title: j.title,
      org: j.job_location,
      desc: [j.job_type, j.salary].filter(Boolean).join(' · '),
      tag: 'Community',
      featuredUntil: j.featured_until,
      url:
        origin +
        '/job-posting?listing=' +
        Number(j.id) +
        '#job-' +
        Number(j.id),
    }));
    const govt = (data.freejobalert || [])
      .map((j) => ({
        title: j.posts || j.title,
        org: j.organization,
        desc: j.qualification,
        keywords: [j.title, j.advt].join(' '),
        tag: 'Government',
        end: stamp(j.last_date),
        date: j.last_date,
        url: j.link,
        posted: stamp(j.post_date),
      }))
      .filter((j) => !j.end || j.end >= today())
      .sort((a, b) => b.posted - a.posted);
    if (category === 'Local') return local;
    if (category === 'Government') return govt;
    if (category === 'Closing soon')
      return govt.filter((j) => j.end).sort((a, b) => a.end - b.end);
    return [...local, ...govt];
  }
  if (category === 'news') return newsRows(data);
  const board = ['jkssb', 'jkpsc'].includes(category);
  return (data[board ? category : 'jobupdates'] || [])
    .filter((j) => board || j.group === category)
    .map((j) => ({
      title: j.title,
      org: j.source || 'FreeJobAlert',
      tag: board
        ? category.toUpperCase()
        : ['regional', 'trending', 'new'].includes(category)
          ? 'J&K'
          : 'All India',
      date: j.date,
      url: j.link,
    }));
}
function filter(rows, q) {
  return rows.filter(
    (j) =>
      (j.tag === 'News' ? !!newsUrl(j.url) : trusted(j.url)) &&
      q
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((w) =>
          [j.title, j.org, j.desc, j.keywords, j.tag]
            .join(' ')
            .toLowerCase()
            .includes(w),
        ),
  );
}
module.exports = { origin, getRows, filter, stamp, today, day };

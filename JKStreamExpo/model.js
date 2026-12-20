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
function getRows(data, category) {
  if (['All jobs', 'Local', 'Government', 'Closing soon'].includes(category)) {
    const local = (data['community-jobs'] || []).map((j) => ({
      title: j.title,
      org: j.job_location,
      desc: [j.job_type, j.salary].filter(Boolean).join(' · '),
      tag: 'Community',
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
  if (category === 'news') {
    const rows = ['news2', 'news', 'gknews'].flatMap((key) =>
      (data[key] || []).map((j) => ({
        title: j.title || j.gktitle,
        url: j.read_more_url || j.link || j.gklink_url,
        tag: 'News',
        date: j.date || j.time,
        org: key === 'gknews' ? 'JKAdworld' : 'JK Stream',
      })),
    );
    return [...new Map(rows.map((x) => [x.url, x])).values()];
  }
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
      trusted(j.url) &&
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

const sources = {
  news2: 'https://jkalerts.com/category/jammu-kashmir-jobs/',
  news: 'https://www.bing.com/news/search?q=Kashmir',
  news3: 'https://linkingsky.com/government-exams/government-jobs-in-jammu-and-kashmir.html',
  news4: 'https://jkalerts.com/category/jammu-kashmir-notifications/',
  news5: 'https://jkalerts.com/category/jammu-kashmir-jobs/jk-jobs-updates/',
  gknews: 'https://jkadworld.com/category/jammu-kashmir-jobs/'
};
const requests = new WeakMap();
function link(text, href) {
  const element = document.createElement('a');
  element.textContent = text;
  const url = new URL(href);
  if (['https:', 'http:'].includes(url.protocol)) element.href = url.href;
  return element;
}
async function results(box, path, source, next) {
  requests.get(box)?.abort();
  const controller = new AbortController();
  requests.set(box, controller);
  box.textContent = 'Loading…';
  try {
    const response = await fetch(path, {signal: controller.signal});
    if (!response.ok) throw Error();
    const data = await response.json();
    const items = Array.isArray(data) ? data : data.jobs;
    if (!Array.isArray(items)) throw Error();
    const list = document.createElement('ul');
    list.className = 'list';
    for (const item of items) {
      const row = document.createElement('li');
      const title = item.title || item.gktitle || item.organization;
      const href = item.read_more_url || item.gklink_url || item.apply_url || item.link;
      row.append(link(title || 'View opening', new URL(href && href !== '#' ? href : source, source)));
      const meta = [item.posts, item.place, item.qualification, item.date, item.time,
        item.last_date && 'Apply by ' + item.last_date, ...(item.qualifications || []),
        ...Object.entries(item.details || {}).map(([k,v]) => k + ': ' + v)].filter(Boolean);
      if (meta.length) {
        const detail = document.createElement('p');
        detail.textContent = meta.join(' · ');
        row.append(detail);
      }
      list.append(row);
    }
    box.replaceChildren(items.length ? list : 'No listings were returned. ');
    if (items.length && next) {
      const button = document.createElement('button');
      button.textContent = 'Next page';
      button.onclick = next;
      box.append(button, ' ');
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    box.textContent = 'The feed could not be loaded. ';
    const retry = document.createElement('button');
    retry.textContent = 'Retry';
    retry.onclick = () => results(box, path, source, next);
    box.append(retry, ' ');
  }
  box.append(link('Open source ↗', source));
}
const feed = document.querySelector('#feed');
function updateFeed() { results(document.querySelector('#feed-results'), '/api/' + feed.value, sources[feed.value]); }
feed.addEventListener('change', updateFeed);
updateFeed();
document.querySelector('#district-form').onsubmit = event => {
  event.preventDefault();
  const district = event.currentTarget.elements.district.value.toLowerCase();
  results(document.querySelector('#district-results'), '/api/jobs/' + district,
    'https://www.freejobalert.com/search-jobs/jobs-in-' + district + '/');
};
document.querySelector('#search-form').onsubmit = event => {
  event.preventDefault();
  const query = encodeURIComponent(event.currentTarget.elements.query.value.trim());
  function load(page) {
    results(document.querySelector('#search-results'), '/scrape?q=' + query + '&page=' + page,
      'https://www.google.com/about/careers/applications/jobs/results?q=' + query, () => load(page + 1));
  }
  load(1);
};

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
const snapshots = JSON.parse(document.querySelector('#feed-snapshots').textContent);
const feedStatus = document.querySelector('#feed-status');
const memory = new Map();

function readSaved(path) {
  if (memory.has(path)) return memory.get(path);
  if (!path.startsWith('/api/')) return null;
  try {
    const item = JSON.parse(sessionStorage.getItem('jk-feed:' + path));
    if (item && Array.isArray(item.items) && Date.now() - item.at < 86400000) return item;
  } catch { /* Storage can be disabled. */ }
  return null;
}

function remember(path, items) {
  const value = {items, at: Date.now()};
  if (memory.size >= 36) memory.delete(memory.keys().next().value);
  memory.set(path, value);
  if (path.startsWith('/api/')) {
    try { sessionStorage.setItem('jk-feed:' + path, JSON.stringify(value)); } catch { /* Quota or private mode. */ }
  }
}

function paint(box, items, source, next) {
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
  box.append(link('Open source ↗', source));
}

async function results(box, path, source, next, snapshot) {
  requests.get(box)?.abort();
  const controller = new AbortController();
  requests.set(box, controller);
  const isFeed = box.id === 'feed-results';
  const cached = readSaved(path);
  const initial = cached?.items || snapshot?.items;
  const status = isFeed ? feedStatus : document.createElement('small');
  if (initial) {
    paint(box, initial, source, next);
    if (cached && Date.now() - cached.at < 300000) {
      status.textContent = 'Updated this session';
      return;
    }
    const savedDate = new Date(cached?.at || snapshot.updated).toLocaleDateString(undefined, {month:'short', day:'numeric', year:'numeric'});
    status.textContent = 'Saved ' + savedDate + ' · Checking for updates…';
  } else {
    box.textContent = 'Loading listings…';
    status.textContent = '';
  }
  try {
    const response = await fetch(path, {signal: controller.signal});
    if (!response.ok) throw Error();
    const data = await response.json();
    if (controller.signal.aborted) return;
    const items = Array.isArray(data) ? data : data.jobs;
    if (!Array.isArray(items)) throw Error();
    paint(box, items, source, next);
    if (!response.headers.get('X-Feed-Stale')) {
      remember(path, items);
      status.textContent = items.length + ' listings';
    } else {
      status.textContent = 'Showing previously retrieved listings.';
    }
  } catch {
    if (controller.signal.aborted) return;
    const message = initial ? 'Showing saved listings. Refresh unavailable. ' : 'The feed could not be loaded. ';
    if (initial && snapshot && !cached) status.textContent = 'Saved ' + snapshot.updated.slice(0,10) + ' · ' + message;
    else status.textContent = message;
    if (!initial) box.replaceChildren(link('Open source ↗', source));
    const retry = document.createElement('button');
    retry.textContent = 'Retry';
    retry.onclick = () => results(box, path, source, next, snapshot);
    if (!isFeed) box.append(status);
    status.append(retry);
  }
}
const feed = document.querySelector('#feed');
function updateFeed() { results(document.querySelector('#feed-results'), '/api/' + feed.value, sources[feed.value], null, snapshots[feed.value]); }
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

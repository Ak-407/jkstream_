const statusFor = name => document.querySelector('[data-status="' + name + '"]');
const slots = [...document.querySelectorAll('[data-feed]')];
const pending = [];
const scheduled = new Set();
let refreshing = 0;

const loadingLine = document.getElementById('loading-bar');
let activeRequests = 0;

function beginNavbarLoad() {
  activeRequests++;
  loadingLine.dataset.state = 'loading';
  return () => {
    if (--activeRequests === 0) loadingLine.dataset.state = 'finishing';
  };
}

loadingLine.addEventListener('animationend', event => {
  if (event.animationName === 'navbar-line-fade' && loadingLine.dataset.state === 'finishing') {
    delete loadingLine.dataset.state;
  }
});

async function refreshFeed(name) {
  const status = statusFor(name);
  const finishLoad = beginNavbarLoad();
  try {
    const response = await fetch('/feeds/' + name);
    if (!response.ok) throw Error();
    const fragment = document.createElement('template');
    fragment.innerHTML = await response.text();
    for (const template of fragment.content.querySelectorAll('template[data-slot]')) {
      const slot = document.getElementById(template.dataset.slot);
      if (slot?.dataset.feed !== name || slot.contains(document.activeElement)) continue;
      const scroll = slot.scrollLeft;
      slot.replaceChildren(template.content);
      slot.scrollLeft = scroll;
    }
    const date = response.headers.get('X-Feed-Updated')?.slice(0, 10);
    if (status) status.textContent = (response.headers.get('X-Feed-Stale') ? 'Saved ' : 'Updated ') + (date || '');
    updateRails();
  } catch {
    if (!status) return;
    const label = status.dataset.saved || status.textContent;
    status.dataset.saved = label;
    status.textContent = label.startsWith('Saved') ? label + ' · ' : 'Publisher unavailable · ';
    const retry = document.createElement('button');
    retry.className = 'retry-link';
    retry.textContent = 'Retry';
    retry.onclick = () => {
      status.textContent = 'Refreshing…';
      enqueue(name);
    };
    status.append(retry);
  } finally {
    finishLoad();
  }
}

function enqueue(name) {
  if (scheduled.has(name)) return;
  scheduled.add(name);
  pending.push(name);
  drain();
}

function drain() {
  while (refreshing < 2 && pending.length) {
    const name = pending.shift();
    refreshing++;
    refreshFeed(name).finally(() => {
      scheduled.delete(name);
      refreshing--;
      drain();
    });
  }
}

// Group slots by publisher. One response updates the hero, its side stories and its rail.
if ('IntersectionObserver' in window) {
  const seen = new Set();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const name = entry.target.dataset.feed;
      if (!seen.has(name)) {
        seen.add(name);
        enqueue(name);
      }
      observer.unobserve(entry.target);
    }
  }, {rootMargin: '200px'});
  slots.forEach(slot => observer.observe(slot));
} else {
  new Set(slots.map(slot => slot.dataset.feed)).forEach(enqueue);
}

function fallbackImage(img) {
  if (img instanceof HTMLImageElement && img.closest('[data-feed]') && !img.src.endsWith('/static/story-fallback.webp')) {
    img.src = '/static/story-fallback.webp';
  }
}
document.addEventListener('error', event => fallbackImage(event.target), true);
// A hero image can finish before a deferred script executes.
document.querySelectorAll('[data-feed] img').forEach(img => {
  if (img.complete && !img.naturalWidth) fallbackImage(img);
});

function updateRails() {
  for (const control of document.querySelectorAll('[data-slide]')) {
    const rail = document.getElementById(control.getAttribute('aria-controls'));
    const end = rail.scrollWidth - rail.clientWidth - rail.scrollLeft;
    control.disabled = Number(control.dataset.slide) < 0 ? rail.scrollLeft < 2 : end < 2;
  }
}
document.querySelectorAll('[data-slide]').forEach(control => {
  control.onclick = () => {
    const rail = document.getElementById(control.getAttribute('aria-controls'));
    rail.scrollBy({left: Number(control.dataset.slide) * rail.clientWidth});
  };
});
document.querySelectorAll('.news-rail').forEach(rail => rail.addEventListener('scroll', updateRails, {passive: true}));
window.addEventListener('resize', updateRails);
updateRails();

const ticker = document.getElementById('headlineTicker');
function advanceTicker() {
  const next = [...ticker.children].find(item => item.offsetLeft > ticker.scrollLeft + 2);
  ticker.scrollTo({left: next?.offsetLeft || 0});
}
document.getElementById('ticker-next').onclick = advanceTicker;
const pauseTicker = document.getElementById('ticker-pause');
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
function setTickerState() {
  pauseTicker.textContent = paused ? '▶' : '❚❚';
  pauseTicker.setAttribute('aria-label', paused ? 'Play breaking headlines' : 'Pause breaking headlines');
}
setTickerState();
pauseTicker.onclick = () => { paused = !paused; setTickerState(); };
setInterval(() => {
  if (!paused && !document.hidden && !ticker.parentElement.matches(':hover, :focus-within')) advanceTicker();
}, 7000);

const tabs = [...document.querySelectorAll('[role=tab]')];
function openTab(active) {
  tabs.forEach(tab => {
    const selected = tab === active;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  });
  updateRails();
}
tabs.forEach(tab => {
  tab.onclick = () => openTab(tab);
  tab.onkeydown = event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[1] : tabs.find(other => other !== tab);
    openTab(next);
    next.focus();
  };
});

const inflight = new WeakMap();
const searches = new Map();
function addLink(parent, title, href) {
  try {
    const url = new URL(href);
    if (!['http:', 'https:'].includes(url.protocol)) return;
    const a = document.createElement('a');
    a.href = url.href;
    a.textContent = title;
    parent.append(a);
  } catch { /* Some publishers omit the application link. */ }
}

async function search(box, path, source, next) {
  inflight.get(box)?.abort();
  const controller = new AbortController();
  inflight.set(box, controller);
  box.textContent = 'Checking the publisher…';
  box.setAttribute('aria-busy', 'true');
  const finishLoad = beginNavbarLoad();
  try {
    let result = searches.get(path);
    if (!result || Date.now() - result.at > 300000) {
      const response = await fetch(path, {signal: controller.signal});
      if (!response.ok) throw Error();
      const data = await response.json();
      const jobs = Array.isArray(data) ? data : data.jobs;
      if (!Array.isArray(jobs)) throw Error();
      result = {at: Date.now(), jobs};
      if (searches.size >= 32) searches.delete(searches.keys().next().value);
      searches.set(path, result);
    }
    if (controller.signal.aborted) return;
    box.textContent = result.jobs.length ? '' : 'No current openings were returned. ';
    for (const job of result.jobs) {
      const article = document.createElement('article');
      article.className = 'notification-row';
      const title = document.createElement('h3');
      title.textContent = job.title || job.organization;
      const details = document.createElement('p');
      details.textContent = [job.place, ...(job.qualifications || []),
        ...Object.entries(job.details || {}).map(([key, value]) => key + ': ' + value)].filter(Boolean).join(' · ');
      article.append(title, details);
      addLink(article, 'View opening ↗', job.apply_url || job.link || source);
      box.append(article);
    }
    if (result.jobs.length && next) {
      const button = document.createElement('button');
      button.className = 'btn btn-success btn-pill me-2';
      button.textContent = 'Next page';
      button.onclick = next;
      box.append(button);
    }
  } catch {
    if (controller.signal.aborted) return;
    box.textContent = 'The publisher is unavailable. ';
    const retry = document.createElement('button');
    retry.className = 'btn btn-outline-success btn-pill me-2';
    retry.textContent = 'Retry';
    retry.onclick = () => search(box, path, source, next);
    box.append(retry);
  } finally {
    finishLoad();
    if (inflight.get(box) === controller) {
      inflight.delete(box);
      box.removeAttribute('aria-busy');
    }
  }
  addLink(box, 'Open publisher ↗', source);
}

const districtGrid = document.querySelector('.districts-grid');
const districtBox = document.querySelector('#districtJobBox');
const districtResults = document.querySelector('#district-results');
let selectedDistrict;
districtGrid.onclick = event => {
  const button = event.target.closest('[data-district]');
  if (!button) return;
  selectedDistrict = button;
  districtGrid.hidden = true;
  districtBox.hidden = false;
  const title = document.querySelector('#districtTitle');
  title.textContent = button.textContent + ' district jobs';
  title.focus();
  const district = encodeURIComponent(button.dataset.district);
  search(districtResults, '/api/jobs/' + district, 'https://www.freejobalert.com/search-jobs/jobs-in-' + district + '/');
};
document.querySelector('#district-back').onclick = () => {
  inflight.get(districtResults)?.abort();
  districtBox.hidden = true;
  districtGrid.hidden = false;
  selectedDistrict?.focus();
};
document.querySelector('#search-form').onsubmit = event => {
  event.preventDefault();
  const q = event.currentTarget.elements.query.value.trim();
  if (!q) return;
  const source = 'https://www.google.com/about/careers/applications/jobs/results?q=' + encodeURIComponent(q);
  function load(page) {
    const params = new URLSearchParams({q, page});
    search(document.querySelector('#search-results'), '/scrape?' + params, source, () => load(page + 1));
  }
  load(1);
};

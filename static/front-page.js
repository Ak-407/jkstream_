const statusFor = name => document.querySelector('[data-status="' + name + '"]');
const slots = [...document.querySelectorAll('[data-feed]')];
const cardRails = slots.filter(slot => slot.matches('#panel-news .news-rail'));
const railUpdates = [];
const cardMotion = matchMedia('(prefers-reduced-motion: reduce)');
const cardHover = matchMedia('(hover: hover)');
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
  const rails = cardRails.filter(rail => rail.dataset.feed === name);
  rails.forEach(rail => rail.setAttribute('aria-busy', 'true'));
  const finishLoad = beginNavbarLoad();
  try {
    const response = await fetch('/feeds/' + name);
    if (!response.ok) throw Error();
    const fragment = document.createElement('template');
    fragment.innerHTML = await response.text();
    for (const template of fragment.content.querySelectorAll('template[data-slot]')) {
      const slot = document.getElementById(template.dataset.slot);
      if (slot?.dataset.feed !== name) continue;
      if (slot !== document.activeElement && slot.contains(document.activeElement)) continue;
      if (rails.includes(slot) && !template.content.querySelector('.jk-card')) {
        showEmptyRail(slot);
        continue;
      }
      const scroll = slot.scrollLeft;
      slot.replaceChildren(template.content);
      slot.scrollLeft = scroll;
      if (rails.includes(slot)) slot.querySelectorAll('img').forEach(img => {
        if (img.complete) finishCardImage(img);
      });
    }
    const date = response.headers.get('X-Feed-Updated')?.slice(0, 10);
    if (status) status.textContent = (response.headers.get('X-Feed-Stale') ? 'Saved ' : 'Updated ') + (date || '');
  } catch {
    rails.forEach(showEmptyRail);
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
    rails.forEach(rail => rail.removeAttribute('aria-busy'));
    updateRails();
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
function finishCardImage(img) {
  if (!(img instanceof HTMLImageElement) || !img.parentElement?.matches('.news-card-media')) return;
  if (!img.naturalWidth && !img.src.endsWith('/static/story-fallback.webp')) return;
  const ratio = img.naturalWidth / img.naturalHeight;
  img.hidden = !img.naturalWidth;
  img.parentElement.classList.toggle('is-poster', ratio < 1.35 || ratio > 2.4);
  img.parentElement.classList.add('is-ready');
}
document.addEventListener('load', event => finishCardImage(event.target), true);
document.addEventListener('error', event => {
  finishCardImage(event.target);
  fallbackImage(event.target);
}, true);
// A hero image can finish before a deferred script executes.
document.querySelectorAll('[data-feed] img').forEach(img => {
  if (img.complete) {
    finishCardImage(img);
    if (!img.naturalWidth) fallbackImage(img);
  }
});

function showEmptyRail(rail) {
  if (rail.querySelector('.jk-card')) return;
  const message = document.createElement('p');
  message.className = 'news-rail-empty';
  message.textContent = 'No updates are available in this feed yet.';
  rail.replaceChildren(message);
}

function updateRails() {
  railUpdates.forEach(update => update());
}

function initCardRail(rail) {
  const section = rail.closest('.feed-section');
  const controls = section.querySelector('.rail-controls');
  const previous = controls.querySelector('[data-slide="-1"]');
  const next = controls.querySelector('[data-slide="1"]');
  const toggle = controls.querySelector('[data-rotate]');
  let visible = !('IntersectionObserver' in window);
  let playing = !cardMotion.matches;
  let timer;

  function move(direction, wrap = false) {
    const card = rail.querySelector('.jk-card');
    if (!card?.nextElementSibling) return;
    const stride = card.nextElementSibling.offsetLeft - card.offsetLeft;
    if (stride <= 0) return;
    const max = rail.scrollWidth - rail.clientWidth;
    const at = rail.scrollLeft;
    const step = direction > 0 ? Math.floor((at + 2) / stride) + 1 : Math.ceil((at - 2) / stride) - 1;
    const restart = wrap && max - at < 2;
    const left = restart ? 0 : Math.max(0, Math.min(max, step * stride));
    rail.scrollTo({left, behavior: cardMotion.matches || restart ? 'instant' : 'smooth'});
  }

  function update() {
    clearTimeout(timer);
    const max = rail.scrollWidth - rail.clientWidth;
    controls.hidden = !rail.clientWidth || max < 2 || !rail.querySelector('.jk-card');
    previous.disabled = rail.scrollLeft < 2;
    next.disabled = max - rail.scrollLeft < 2;
    if (controls.hidden || !playing || !visible || document.hidden) return;
    timer = setTimeout(() => {
      const reading = section.contains(document.activeElement) && document.activeElement !== toggle;
      if (!reading && !(cardHover.matches && rail.matches(':hover'))) move(1, true);
      update();
    }, 5500);
  }

  function setPlaying(value) {
    playing = value;
    toggle.dataset.playing = String(value);
    const label = (value ? 'Pause' : 'Start') + ' automatic sliding in ' + rail.getAttribute('aria-label');
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    update();
  }

  previous.onclick = () => move(-1);
  next.onclick = () => move(1);
  toggle.onclick = () => setPlaying(!playing);
  rail.addEventListener('keydown', event => {
    if (event.target !== rail || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1);
  });
  rail.addEventListener('scroll', update, {passive: true});
  rail.addEventListener('pointerdown', () => clearTimeout(timer));
  rail.addEventListener('pointerup', update);
  rail.addEventListener('pointercancel', update);
  rail.addEventListener('pointerleave', update);
  document.addEventListener('visibilitychange', update);
  cardMotion.addEventListener('change', () => { if (cardMotion.matches) setPlaying(false); });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= .35;
      update();
    }, {threshold: [0, .35]});
    observer.observe(rail);
  }
  setPlaying(playing);
  return update;
}
for (const rail of cardRails) railUpdates.push(initCardRail(rail));
window.addEventListener('resize', updateRails);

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

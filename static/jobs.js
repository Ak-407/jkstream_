// Build one searchable list from the rendered feeds, including the initial CDN snapshot.
(() => {
  const $ = selector => document.querySelector(selector);
  const form = $('#job-finder');
  const grid = $('#job-grid');
  const heading = $('#jobs-title');
  const more = $('#more-jobs');
  const filters = [...document.querySelectorAll('[data-filter]')];
  const districts = [...form.elements.district.options].map(option => option.value).filter(Boolean);
  const summary = $('#search-summary');
  const empty = $('.job-empty');
  const extra = $('#extra-openings');
  const storageKey = 'jkstream:bookmarks:1';
  const saved = new Map();
  const art = ['bank', 'school', 'briefcase', 'building', 'health', 'shield', 'code', 'layers'];
  const pageSize = 6;
  const dateFormat = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
  const indiaToday = Math.floor((Date.now() + 19800000) / 86400000) * 86400000;
  let jobs = [];
  let filter = 'all';
  let limit = pageSize;
  let question = '';
  let district = '';
  let noticeTimeout;

  function dateValue(value) {
    const dmy = value?.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) return Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]);
    const time = value && Date.parse(value.replace(/(\d)(st|nd|rd|th)\b/ig, '$1') + ' UTC');
    return Number.isFinite(time) ? time : 0;
  }

  function artFor(text, gov) {
    if (/medical|hospital|health|nurs|skims|aiims|doctor/i.test(text)) return 'health';
    if (/police|army|rifles|crpf|constable|defence|inspector/i.test(text)) return 'shield';
    if (/college|school|universit|teaching|teacher|faculty|professor|education|iit\b|skuast/i.test(text)) return 'school';
    if (/software|developer|systems|computer/i.test(text)) return 'code';
    if (/engineer|technical|technician|auto/i.test(text)) return 'layers';
    if (gov || /bank|finance/i.test(text)) return 'bank';
    if (/company|management|pvt|ltd|private/i.test(text)) return 'building';
    return 'briefcase';
  }

  function safeLink(value) {
    try { return ['https:', 'http:'].includes(new URL(value).protocol); }
    catch { return false; }
  }

  function readJob(row) {
    const link = row.matches('a') ? row : row.querySelector('a');
    if (!link || !safeLink(link.href)) return;
    const feed = row.closest('[data-feed]').dataset.feed;
    const official = feed === 'news3';
    const org = row.querySelector('h3')?.textContent.trim();
    const title = (official ? row.querySelector('.posts').textContent : link.textContent)
      .trim().replace(/\.$/, '').replace(/\s+/g, ' ');
    if (!title) return;
    const url = new URL(link.href);
    const publisher = {'jkalerts.com':'JK Alerts', 'jkadworld.com':'JK Adworld'}[url.hostname.replace(/^www\./,'')];
    const detail = row.querySelector('p')?.textContent || '';
    const terms = [title, official && org, detail].filter(Boolean).join(' ');
    const deadline = dateValue(row.dataset.deadline);
    const govt = official || (feed === 'news' && !!publisher) ||
      /\b(JKSSB|JKPSC|SSC|UPSC|RBI|SBI|SKIMS|SKUAST|railways?|government|govt|AIIMS|JKBOSE|IIT|IIM)\b/i.test(title);
    // Publishers mix reporting and recruitment. News stays searchable, outside the default job list.
    const news = !official && (feed === 'news4' || /kashmir-news|jammu-kashmir-news/.test(url.pathname) ||
      (feed === 'news' && !publisher) || (!/jobs?|recruit|vacanc|posts?\b|hiring|openings?|apply|walk.?in|positions?/i.test(title) && feed !== 'news5'));
    const localText = terms.replace(/jammu (?:and|&) kashmir/ig, 'J&K');
    const place = districts.find(name => new RegExp('\\b' + name + '\\b', 'i').test(localText));
    const local = !!place || ['news2','news5'].includes(feed) || /kashmir|J&K|JKSSB|JKPSC|JKBOSE|SKIMS|SKUAST/i.test(terms);
    const location = place || (local ? 'Jammu & Kashmir' : '');
    return {url:link.href, title, subtitle:official ? org : publisher || url.hostname,
      date:dateValue(row.dataset.date), deadline, place:location, govt, local, news,
      icon:artFor(official ? title + ' ' + org : title, govt), terms};
  }

  function collect() {
    const unique = new Map();
    for (const row of document.querySelectorAll('#panel-news .jk-card, #panel-news .notification-row[data-date], #panel-news a.notification-row')) {
      const job = readJob(row);
      if (!job) continue;
      const existing = unique.get(job.url);
      if (!existing || (!job.news && (!existing.date || existing.news))) {
        unique.delete(job.url);
        unique.set(job.url,job);
      }
    }
    const ordered = [...unique.values()].sort((a,b) => Number(a.news) - Number(b.news) || b.date - a.date);
    const seen = new Set();
    jobs = ordered.filter(job => {
      // Different websites often carry the exact same announcement, sometimes with an expanded acronym.
      const short = job.title.replace(/^.+?\(([A-Z]{3,9})\)\s+/, '$1 ');
      const key = [short.toLowerCase().replace(/[^a-z0-9]+/g, ' '), job.date, job.deadline, job.deadline ? job.subtitle : ''].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function loadSaved() {
    try {
      const entries = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(entries)) return;
      saved.clear();
      for (const job of entries) {
        if (job && safeLink(job.url) && typeof job.title === 'string' && art.includes(job.icon)) saved.set(job.url, job);
      }
    } catch { /* In private browsing the in-memory collection still works. */ }
  }

  function setBookmark(button, job) {
    const on = saved.has(job.url);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', (on ? 'Remove saved job ' : 'Save job ') + job.title);
    button.title = on ? 'Remove from saved jobs' : 'Save job';
  }

  function showCount() {
    const count = $('#saved-count');
    count.hidden = !saved.size;
    count.textContent = saved.size;
  }

  function bookmark(job, button) {
    if (saved.has(job.url)) saved.delete(job.url);
    else saved.set(job.url,job);
    const notice = $('#save-notice');
    notice.textContent = saved.has(job.url) ? 'Job saved on this device' : 'Removed from saved jobs';
    try { localStorage.setItem(storageKey,JSON.stringify([...saved.values()])); }
    catch { notice.textContent = 'Storage unavailable. Changes only last until you reload.'; }
    clearTimeout(noticeTimeout);
    noticeTimeout = setTimeout(() => { notice.textContent = ''; }, 2600);
    setBookmark(button,job);
    showCount();
    if (filter === 'saved') {
      const pos = [...grid.querySelectorAll('button')].indexOf(button);
      render();
      const buttons = grid.querySelectorAll('button');
      (buttons[pos] || buttons[pos - 1] || $('.job-empty button')).focus({preventScroll:true});
    }
  }

  function card(job) {
    const item = $('#job-template').content.firstElementChild.cloneNode(true);
    const find = selector => item.querySelector(selector);
    item.dataset.art = job.icon;
    find('.emblem use').setAttribute('href','/static/icons.svg#' + job.icon);
    const title = find('h3 a');
    title.textContent = job.title;
    title.href = job.url;
    find('.opening-title span').textContent = job.subtitle;
    const meta = item.querySelectorAll('.opening-meta > span');
    function field(el,text) {
      if (!text) el.remove();
      else el.querySelector('span').textContent = text;
    }
    field(meta[0],job.place);
    const by = Number.isFinite(job.deadline) && job.deadline;
    const day = by || job.date;
    field(meta[1],day && Number.isFinite(day) && day < 8640000000000000
      ? (by ? (by < indiaToday ? 'Closed ' : 'Apply by ') : '') + dateFormat.format(day) : '');
    const tag = find('.tag');
    const label = job.news ? 'News & notices' : job.govt ? 'Government' : job.local ? 'J&K jobs' : 'Recruitment';
    tag.textContent = label;
    tag.classList.toggle('govt',job.govt);
    const button = find('.save-job');
    setBookmark(button,job);
    button.onclick = () => bookmark(job,button);
    return item;
  }

  function matches(text, query) {
    const related = {
      teaching: /teacher|teaching|faculty|professor|lecturer|educator/i,
      banking: /bank|\brbi\b|\bsbi\b|nabard/i,
      engineering: /engineer|technical|technician/i
    };
    return query.toLowerCase().split(/\s+/).every(word =>
      text.toLowerCase().includes(word) || (Object.hasOwn(related,word) && related[word].test(text)));
  }

  function render() {
    const searching = !!(question || district);
    const global = filter === 'global';
    filters.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.filter === filter)));
    heading.textContent = global ? 'Global jobs' : filter === 'saved' ? 'Saved jobs' : searching ? 'Search results' : 'Latest jobs';
    $('#panel-global').hidden = !global;
    $('#matching').hidden = global;
    summary.hidden = !searching;
    if (global) return;
    const list = filter === 'saved' ? [...saved.values()].reverse() : jobs.filter(job => {
      if (job.deadline && job.deadline < indiaToday) return false;
      if (filter === 'government' && !job.govt || filter === 'local' && !job.local) return false;
      if (job.news && !question) return false;
      if (district && !new RegExp('\\b' + district + '\\b','i').test(job.terms)) return false;
      return matches(job.terms, question);
    });
    if (searching) summary.querySelector('span').textContent = list.length + (list.length === 1 ? ' result' : ' results') +
      (question ? ' for “' + question + '”' : '') + (district ? ' in ' + district : '');
    const previous = document.activeElement;
    const index = [...grid.querySelectorAll('button,a')].indexOf(previous);
    const href = previous?.closest('.opening')?.querySelector('a').href;
    grid.replaceChildren(...list.slice(0,limit).map(card));
    if (index !== -1) {
      const row = [...grid.children].find(item => item.querySelector('a').href === href);
      (row?.querySelector(previous.tagName) || heading).focus({preventScroll:true});
    }
    more.hidden = list.length <= limit;
    empty.hidden = list.length > 0 || !!district;
    if (!empty.hidden) {
      const isSaved = filter === 'saved';
      empty.querySelector('h3').textContent = isSaved ? 'No saved jobs yet' : 'No matching listings';
      empty.querySelector('p').textContent = isSaved ? 'Use the bookmark on any job to keep it here on this device.' :
        'Try a different keyword, or browse another district.';
    }
  }

  function select(key, scroll = false, criteria = {}) {
    filter = key;
    limit = pageSize;
    question = criteria.keyword || '';
    district = criteria.district || '';
    form.elements.keyword.value = question;
    form.elements.district.value = district;
    inflight.get(extra)?.abort();
    $('#district-more').hidden = !district || key === 'government';
    if (!$('#district-more').hidden) {
      $('#district-more h3').textContent = 'More from ' + district;
      districtSearch(extra, district, job => matches([job.organization,...Object.values(job.details || {})].join(' '),question));
    }
    render();
    if (scroll) {
      heading.focus({preventScroll:true});
      $('#jobsSection').scrollIntoView({behavior:cardMotion.matches ? 'instant' : 'smooth'});
    }
  }

  filters.forEach(button => {
    button.onclick = () => {
      const next = button.dataset.filter;
      const keep = !['saved','global'].includes(next);
      select(next, false, keep ? {keyword:question, district} : {});
    };
  });
  form.onsubmit = event => {
    event.preventDefault();
    select('all',true,{keyword:form.elements.keyword.value.trim(),district:form.elements.district.value});
  };
  document.querySelectorAll('[data-term]').forEach(button => {
    button.onclick = () => select('all',true,{keyword:button.dataset.term});
  });
  $('#clear-search').onclick = $('.job-empty button').onclick = () => select('all',true);
  more.onclick = () => {
    const start = limit;
    limit += pageSize;
    render();
    grid.children[start]?.querySelector('a').focus({preventScroll:true});
  };
  function openSection(hash) {
    const key = {'#saved':'saved','#jobsSection':'all','#global':'global','#government':'government'}[hash];
    if (key) select(key,true);
    return !!key;
  }
  document.querySelectorAll('a[href^="/#"]').forEach(link => {
    link.addEventListener('click', event => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && openSection(link.hash)) event.preventDefault();
    });
  });
  window.addEventListener('hashchange', () => openSection(location.hash));
  window.addEventListener('storage', event => {
    if (!event.key || event.key === storageKey) { loadSaved(); showCount(); render(); }
  });
  document.addEventListener('feed-updated', () => { collect(); render(); });
  loadSaved();
  showCount();
  collect();
  if (!openSection(location.hash)) render();
})();

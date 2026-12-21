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

  const area = $('#local-region');
  const city = $('#local-city');
  const keyword = $('#local-query');
  const regions = [...area.options].map(o => o.value).filter(Boolean);
  const districtRegion = name => ['Kargil','Leh'].includes(name) ? 'Ladakh' : 'Jammu & Kashmir';
  const states = regions.map(name => [name, new RegExp('\\b'+name.replaceAll('&','(?:and|&)')+'\\b','i')]);
  const publicJobs = [];
  let districtTimer;

  function locationFor(text, regional = false) {
    const normalized = text.replace(/jammu (?:and|&) kashmir/ig, 'J&K');
    const places = districts.filter(name => new RegExp('\\b'+name+'\\b','i').test(normalized));
    const region = places.length ? districtRegion(places[0]) : states.find(([,re]) => re.test(text))?.[0]
      || (regional || /kashmir|J&K|JKSSB|JKPSC|JKBOSE|SKIMS|SKUAST/i.test(text) ? 'Jammu & Kashmir' : '');
    return {places, region};
  }

  function cityOptions(selected = '') {
    const names = new Set(districts.filter(name => !area.value || districtRegion(name) === area.value));
    for (const job of jobs) {
      if (!job.news && (!area.value || area.value === job.region)) job.places.forEach(place => names.add(place));
    }
    const values = [...names].sort((a,b) => a.localeCompare(b));
    city.replaceChildren(new Option('All locations',''),...values.map(name => new Option(name,name)));
    if (names.has(selected)) city.value = selected;
    city.disabled = !values.length;
  }

  function communityCard(row) {
    const {title, job_location:location} = row;
    const region = regions.find(name => location.endsWith(', '+name));
    const town = region ? location.slice(0,-region.length-2) : location;
    const geo = locationFor(town);
    const places = geo.places.length && (!region || region === geo.region) ? geo.places : [town];
    return {title, subtitle:[row.job_type,row.salary].filter(Boolean).join(' · '),
      url:new URL('/job-posting?listing='+row.id+'#job-'+row.id,window.location.origin).href,
      terms:[title,row.occupation,location,row.job_type].join(' '), region:region || geo.region,
      places, place:location, local:true, featuredUntil:row.featured_until, community:true, news:false, govt:false, icon:artFor(title,false)};
  }

  async function loadCommunity() {
    const warning = $('#local-warning');
    warning.hidden = true;
    let before = null;
    const rows = [];
    try {
      do {
        const response = await fetch('/api/community-jobs'+(before ? '?before='+before : ''));
        if (!response.ok) throw Error();
        const batch = await response.json();
        rows.push(...batch.items.map(communityCard));
        before = batch.before;
      } while (before);
      publicJobs.splice(0,publicJobs.length,...rows);
      collect();
      render();
    } catch {
      warning.hidden = false;
    }
  }

  $('#local-warning button').onclick = loadCommunity;
  area.onchange = () => { cityOptions(); updateLocal(); };
  city.onchange = () => updateLocal();
  keyword.oninput = () => updateLocal(350);

  function districtResultsForSelection(delay = 0) {
    clearTimeout(districtTimer);
    inflight.get(extra)?.abort();
    const show = filter === 'local' && districts.includes(district) &&
      (!area.value || area.value === districtRegion(district));
    $('#district-more').hidden = !show;
    if (!show) return;
    $('#district-more h3').textContent = 'More from ' + district;
    extra.textContent = 'Checking the publisher…';
    districtTimer = setTimeout(() => districtSearch(extra, district,
      job => matches([job.organization,...Object.values(job.details || {})].join(' '),question)),delay);
  }

  function updateLocal(delay = 0) {
    limit = pageSize;
    question = keyword.value.trim();
    district = city.value;
    form.elements.keyword.value = question;
    form.elements.district.value = districts.includes(district) ? district : '';
    districtResultsForSelection(delay);
    render();
  }
  $('#local-reset').onclick = () => select('local');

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
    const {places,region} = locationFor(terms);
    const local = !!region;
    const location = places.join(', ') || region;
    return {url:link.href, title, subtitle:official ? org : publisher || url.hostname,
      date:dateValue(row.dataset.date), deadline, place:location, places, region, govt, local, news,
      icon:artFor(official ? title + ' ' + org : title, govt), terms};
  }

  const publisher = $('#publisher');
  const board = $('#board');
  const education = $('#education');
  const order = $('#job-order');
  const query = $('#publisher-query');
  let imported = [];
  let updated = '';
  function populate(select, values) {
    const previous = select.value;
    const options = [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b));
    select.replaceChildren(select.options[0], ...options.map(value => new Option(value,value)));
    if (options.includes(previous)) select.value = previous;
  }

  function importListings(rows, stamp) {
    if (!Array.isArray(rows) || !rows.length) return;
    imported = rows.filter(row => safeLink(row.link)).map(row => {
      const {title, organization, qualification = '', posts, advt} = row;
      const terms = [title,organization,posts,advt,qualification,'FreeJobAlert Jammu & Kashmir'].filter(Boolean).join(' ');
      const {places,region} = locationFor(title+' '+organization,true);
      const role = posts && posts.replace(/ – 1 Posts$/, ' – 1 Post');
      return {url:row.link, title:role || title, subtitle:organization, terms, qualification,
        degrees:qualification.split(',').map(s => s.trim()), publisher:true,
        date:dateValue(row.post_date), deadline:dateValue(row.last_date), places, region,
        place:places.join(', ') || region, govt:true, local:true, news:false, icon:artFor(title,true)};
    }).filter(job => !job.deadline || job.deadline >= indiaToday);
    updated = stamp && Number.isFinite(Date.parse(stamp)) ? ' · Updated ' + dateFormat.format(new Date(stamp)) : '';
    populate(board,imported.map(job => job.subtitle));
    populate(education,imported.flatMap(job => job.degrees));
  }

  async function refreshListings() {
    try {
      const response = await fetch('/api/freejobalert');
      if (!response.ok) return;
      importListings(await response.json(),response.headers.get('X-Feed-Updated'));
      collect();
      render();
    } catch { /* Keep the dated snapshot available offline. */ }
  }
  publisher.oninput = () => { limit = pageSize; render(); };
  $('#publisher-reset').onclick = () => {
    query.value = board.value = education.value = '';
    order.value = 'new';
    limit = pageSize;
    render();
  };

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
    const listings = ordered.filter(job => {
      // Different websites often carry the exact same announcement, sometimes with an expanded acronym.
      const short = job.title.replace(/^.+?\(([A-Z]{3,9})\)\s+/, '$1 ');
      const key = [short.toLowerCase().replace(/[^a-z0-9]+/g, ' '), job.date, job.deadline, job.deadline ? job.subtitle : ''].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    listings.push(...imported);
    jobs = [...publicJobs, ...listings.sort((a,b) => Number(b.local)-Number(a.local) || Number(a.news)-Number(b.news) || b.date-a.date)];
    cityOptions(city.value);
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
    if (job.publisher && job.qualification) {
      const line = document.createElement('p');
      line.className = 'qualifications';
      line.textContent = job.qualification;
      line.title = job.qualification;
      find('.opening-head').after(line);
    }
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
    const label = job.community ? 'Community' : job.news ? 'News & notices' : job.govt ? 'Government' : job.local ? 'Local job' : 'Recruitment';
    tag.textContent = job.publisher ? 'FreeJobAlert' : label;
    if (job.publisher && by && by >= indiaToday && by - indiaToday <= 6*86400000) meta[1].classList.add('closing');
    tag.classList.toggle('govt',job.govt);
    if (job.community && job.featuredUntil * 1000 > Date.now()) {
      tag.classList.add('featured-label');
      tag.textContent = '★ Featured';
    }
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
    const alerts = filter === 'freejobalert';
    publisher.hidden = !alerts;
    const nearby = filter === 'local';
    $('#nearby').hidden = !nearby;
    const header = $('.post-link');
    header.href = nearby ? '/jobform' : '/#local';
    header.lastChild.textContent = nearby ? 'Post a Job' : 'Local Jobs';
    header.querySelector('use').setAttribute('href','/static/icons.svg#'+(nearby ? 'plus' : 'pin'));
    filters.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.filter === filter)));
    heading.textContent = alerts ? 'FreeJobAlert' : nearby ? 'Local jobs' : global ? 'Global jobs' : filter === 'saved' ? 'Saved jobs' : searching ? 'Search results' : 'Latest jobs';
    $('#panel-global').hidden = !global;
    $('#matching').hidden = global;
    summary.hidden = !searching || nearby;
    if (global) return;
    const list = filter === 'saved' ? [...saved.values()].reverse() : jobs.filter(job => {
      if (alerts && (!job.publisher || (board.value && job.subtitle !== board.value) ||
        (education.value && !job.degrees.includes(education.value)) || !matches(job.terms,query.value.trim()))) return false;
      if (job.deadline && job.deadline < indiaToday) return false;
      if (filter === 'government' && !job.govt || filter === 'local' && !job.local) return false;
      if (job.news && (!question || nearby)) return false;
      if (nearby && area.value && job.region !== area.value) return false;
      if (district && !job.places.includes(district)) return false;
      return matches(job.terms, question);
    });
    if (alerts) {
      if (order.value === 'closing') list.sort((a,b) => (a.deadline || Infinity)-(b.deadline || Infinity));
      $('#publisher-count').textContent = list.length + (list.length === 1 ? ' listing' : ' listings') + updated;
    }
    if (nearby) $('#nearby-count').textContent = list.length + (list.length === 1 ? ' listed job' : ' listed jobs') +
      (district || area.value ? ' in ' + (district || area.value) : ' across all locations');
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
    empty.hidden = list.length > 0 || !$('#district-more').hidden;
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
    area.value = districts.includes(district) ? districtRegion(district) : '';
    cityOptions(district);
    keyword.value = question;
    form.elements.keyword.value = question;
    form.elements.district.value = district;
    districtResultsForSelection();
    render();
    if (scroll) {
      heading.focus({preventScroll:true});
      $('#jobsSection').scrollIntoView({behavior:cardMotion.matches ? 'instant' : 'smooth'});
    }
  }

  filters.forEach(button => {
    button.onclick = () => {
      const next = button.dataset.filter;
      const keep = filter !== 'local' && !['saved','global','freejobalert'].includes(next);
      history.replaceState(null,'',next === 'all' ? '#jobsSection' : '#'+next);
      select(next, false, keep ? {keyword:question, district} : {});
    };
  });
  form.onsubmit = event => {
    event.preventDefault();
    history.replaceState(null,'',form.elements.district.value ? '#local' : '#jobsSection');
    select(form.elements.district.value ? 'local' : 'all',true,{keyword:form.elements.keyword.value.trim(),district:form.elements.district.value});
  };
  document.querySelectorAll('[data-term]').forEach(button => {
    button.onclick = () => select('all',true,{keyword:button.dataset.term});
  });
  $('#clear-search').onclick = $('.job-empty button').onclick = () => {
    history.replaceState(null,'','#jobsSection');
    select('all',true);
  };
  more.onclick = () => {
    const start = limit;
    limit += pageSize;
    render();
    grid.children[start]?.querySelector('a').focus({preventScroll:true});
  };
  function openSection(hash) {
    const key = {'#freejobalert':'freejobalert','#local':'local','#saved':'saved','#jobsSection':'all','#global':'global','#government':'government'}[hash];
    if (key) select(key,true);
    return !!key;
  }
  document.querySelectorAll('a[href^="/#"]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || link.pathname !== '/') return;
      if (openSection(link.hash)) {
        event.preventDefault();
        if (location.hash !== link.hash) history.pushState(null,'',link.hash);
      }
    });
  });
  window.addEventListener('hashchange', () => location.hash ? openSection(location.hash) : select('all'));
  window.addEventListener('storage', event => {
    if (!event.key || event.key === storageKey) { loadSaved(); showCount(); render(); }
  });
  document.addEventListener('feed-updated', () => { collect(); render(); });
  loadSaved();
  showCount();
  const initial = JSON.parse($('#publisher-jobs').textContent);
  importListings(initial.items,initial.updated);
  refreshListings();
  setInterval(() => { if (!document.hidden) refreshListings(); },300000);
  collect();
  if (!openSection(location.hash)) render();
  loadCommunity();
})();

// The publisher has separate J&K and national widgets. Keep their order and labels.
(() => {
  const initial = JSON.parse(document.querySelector('#update-data').textContent);
  let rows = initial.items || [];
  const time = document.querySelector('#bulletin-time');
  const panels = [...document.querySelectorAll('#job-updates .bulletin')];
  const dateFormat = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
  function renderPanel(panel) {
    const current = panel.querySelector('[aria-pressed=true]');
    const key = current.dataset.group;
    const expanded = panel.dataset.expanded === 'true';
    const items = rows.filter(row => row.group === key && /^https:\/\/(www\.)?freejobalert\.com\//.test(row.link));
    panel.querySelector('h4').textContent = key === 'regional' ? 'Latest Government Jobs in Jammu and Kashmir' : current.textContent;
    const list = panel.querySelector('ol');
    list.replaceChildren();
    for (const [index,row] of items.slice(0,expanded ? items.length : 5).entries()) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = row.link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const badge = document.createElement('span');
      badge.textContent = row.badge || (key === 'reminders' && row.date) || String(index+1).padStart(2,'0');
      badge.classList.toggle('deadline',key === 'reminders');
      const title = document.createElement('div');
      title.textContent = row.title;
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden','true');
      arrow.textContent = '↗';
      link.append(badge,title,arrow);
      li.append(link);
      list.append(li);
    }
    if (!items.length) list.append(Object.assign(document.createElement('li'),{textContent:'No updates available in this category.'}));
    const more = panel.querySelector('.bulletin-more');
    more.hidden = items.length <= 5;
    more.textContent = expanded ? 'Show fewer' : 'Show all ' + items.length;
  }
  for (const panel of panels) {
    const buttons = panel.querySelectorAll('[data-group]');
    buttons.forEach(button => button.onclick = () => {
      buttons.forEach(other => other.setAttribute('aria-pressed',String(other === button)));
      panel.dataset.expanded = 'false';
      renderPanel(panel);
    });
    panel.querySelector('.bulletin-more').onclick = () => {
      panel.dataset.expanded = String(panel.dataset.expanded !== 'true');
      renderPanel(panel);
    };
  }
  function display(stamp) {
    time.textContent = Number.isFinite(Date.parse(stamp)) ? ' · Updated ' + dateFormat.format(new Date(stamp)) : '';
    panels.forEach(renderPanel);
  }
  display(initial.updated);
  async function refresh() {
    if (document.hidden) return;
    try {
      const response = await fetch('/api/jobupdates');
      if (!response.ok) return;
      const items = await response.json();
      if (!Array.isArray(items) || !items.length) return;
      rows = items;
      display(response.headers.get('X-Feed-Updated'));
    } catch { /* The original dated lists remain usable. */ }
  }
  refresh();
  setInterval(refresh,300000);
})();

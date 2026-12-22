// Shared by the JK Stream website and the offline Expo Preview tab.
(() => {
  'use strict';

  const root = document.getElementById('career-preview');
  const native = Array.isArray(window.initialPreviewPicks);
  const tell = (action, data) =>
    window.ReactNativeWebView.postMessage(JSON.stringify({ action, data }));
  const escape = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const paths = {
    jobs: 'M3 7h18v13H3z M9 7V4h6v3 M3 11q9 5 18 0 M12 12v3',
    profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 6 0 0 1 16 0',
    tracker: 'M4 4h16v16H4z M8 9l1 1 2-3 M14 9h2 M8 15l1 1 2-3 M14 15h2',
    alerts: 'M5 11a7 7 0 0 1 14 0v3l2 3H3l2-3z M10 21h4 M12 2v2',
    learn: 'M2 8l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 8v7',
    employers: 'M3 21h18 M5 21V3h10v18 M15 9h4v12 M9 8h2 M9 12h2 M9 16h2',
    admin: 'M3 3v18h18 M8 16v-5 M13 16V5 M18 16V9',
    picks:
      'M12 21S2 15 2 8.5a5.3 5.3 0 0 1 10-2 5.3 5.3 0 0 1 10 2C22 15 12 21 12 21z',
    pin: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    tick: 'M5 12l4 4 10-10',
    verified:
      'M12 2l3 2 4 .5.5 4L22 12l-2.5 3.5-.5 4-4 .5-3 2-3-2-4-.5-.5-4L2 12l2.5-3.5.5-4L9 4z M8 12l3 3 5-6',
    next: 'M5 12h14 M14 6l6 6-6 6',
    external: 'M9 5H4v15h15v-5 M13 4h7v7 M20 4l-10 10',
    plus: 'M12 5v14 M5 12h14',
    sparkle: 'M10 3q0 8-8 9 8 1 8 9 1-8 8-9-7-1-8-9 M19 2v6 M16 5h6',
    save: 'M5 3h14v18l-7-5-7 5z',
    time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 6v6l4 2',
    share:
      'M9 12l8-6 M9 13l8 5 M9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    copy: 'M8 8h12v13H8z M4 16V3h12',
    close: 'M6 6l12 12 M18 6L6 18',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
    down: 'M6 9l6 6 6-6',
    layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
    file: 'M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h4',
  };
  function icon(name, size = 18) {
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  }
  const tabs = {
    jobs: 'Explore',
    profile: 'Profile',
    tracker: 'Tracker',
    alerts: 'Alerts',
    learn: 'Learn',
    employers: 'Employers',
    admin: 'Admin',
  };
  const ideas = [
    [
      'Smart job matching',
      'jobs',
      'Compare skills, district, pay and education.',
    ],
    ['One-tap applications', 'jobs', 'Apply with a saved candidate profile.'],
    [
      'Candidate profiles and CVs',
      'profile',
      'Control when a CV is available.',
    ],
    [
      'Application tracker',
      'tracker',
      'Follow views, shortlists and interviews.',
    ],
    ['Personalised alerts', 'alerts', 'Choose keywords and a district.'],
    ['Walk-in interviews', 'jobs', 'See the venue, date and time.', 'Walk-ins'],
    [
      'Part-time and freelance work',
      'jobs',
      'Explore flexible roles and projects.',
      'Part-time',
    ],
    ['Internships', 'jobs', 'Start with local work experience.', 'Internships'],
    ['Scholarships', 'learn', 'Find funding on the national portal.'],
    ['Previous exam papers', 'learn', 'Browse JKSSB, JKPSC and GATE papers.'],
    [
      'Daily current affairs quiz',
      'learn',
      'Try three questions with explanations.',
    ],
    ['Employer dashboard', 'employers', 'Review CVs and shortlist applicants.'],
    ['Verified employers', 'admin', 'Review badges on sample job listings.'],
    ['Shareable QR posters', 'jobs', 'Create a poster from a job card.'],
    [
      'Admin analytics',
      'admin',
      'See sample listing revenue and hiring activity.',
    ],
    ['Sponsored jobs', 'admin', 'Preview a clearly labelled placement.'],
    [
      'Coaching and business ads',
      'admin',
      'Try a sponsored banner for local partners.',
    ],
    ['College partnerships', 'admin', 'Try a campus opportunity banner.'],
    ['Display ads', 'admin', 'See how an ad slot would fit in the feed.'],
  ];
  // Only selected feature numbers persist. Profiles, CVs and simulations live in this page.
  const key = 'jkstream-preview-picks-v1';
  let picks = new Set();
  try {
    const saved = native
      ? window.initialPreviewPicks
      : JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved))
      picks = new Set(saved.filter((i) => Number.isInteger(i) && ideas[i]));
  } catch {}
  const levels = [
    'Class 10',
    'Class 12',
    'Diploma',
    'Graduate',
    'Postgraduate',
  ];
  const districts =
    'Anantnag Bandipora Baramulla Budgam Doda Ganderbal Jammu Kargil Kathua Kishtwar Kulgam Kupwara Leh Poonch Pulwama Rajouri Ramban Reasi Samba Shopian Srinagar Udhampur'.split(
      ' ',
    );
  const stages = ['Applied', 'Viewed', 'Shortlisted', 'Interview', 'Hired'];
  const categories = [
    'All roles',
    'Walk-ins',
    'Part-time',
    'Freelance',
    'Internships',
    'Saved',
  ];
  const examples = [
    [
      'Frontend developer',
      'Chinar Labs',
      'Srinagar',
      'Full-time',
      38000,
      3,
      'React, JavaScript, CSS',
      'Build mobile-friendly dashboards with a small product team.',
    ],
    [
      'UI design assistant',
      'Zabarwan Studio',
      'Srinagar',
      'Part-time',
      18000,
      1,
      'Figma, CSS, Design',
      'Create layouts and a reusable library of design components.',
      'Rajbagh, Srinagar',
    ],
    [
      'Python developer',
      'Pir Panjal Systems',
      'Jammu',
      'Full-time',
      45000,
      3,
      'Python, SQL, Django',
      'Create APIs and maintain reporting tools.',
      'Gandhi Nagar, Jammu',
    ],
    [
      'Web design project',
      'Kahwa Creative',
      'Remote',
      'Freelance',
      28000,
      1,
      'HTML, CSS, JavaScript',
      'Design and deliver a responsive catalogue for a local business.',
    ],
    [
      'Software intern',
      'Chinar Labs',
      'Srinagar',
      'Internship',
      12000,
      1,
      'JavaScript, React, Git',
      'Work with a mentor on testing and small features for three months.',
    ],
    [
      'Teaching assistant',
      'Valley Learning',
      'Baramulla',
      'Part-time',
      15000,
      3,
      'English, Teaching, Maths',
      'Support students with maths practice and exam preparation.',
      'Main Market, Baramulla',
    ],
    [
      'Accounts executive',
      'Wular Trade',
      'Anantnag',
      'Full-time',
      26000,
      3,
      'Excel, Tally, Accounting',
      'Reconcile invoices and prepare monthly summaries.',
    ],
    [
      'Content writer',
      'Kahwa Creative',
      'Remote',
      'Freelance',
      22000,
      1,
      'English, Writing, SEO',
      'Write a set of travel guides for an online magazine.',
    ],
    [
      'Data analyst intern',
      'Pir Panjal Systems',
      'Jammu',
      'Internship',
      16000,
      2,
      'SQL, Python, Excel',
      'Help prepare dashboards and validate spreadsheet data.',
    ],
  ];
  const seed = () => ({
    jobs: examples.map(
      (
        [title, company, place, type, salary, level, skills, desc, venue],
        id,
      ) => ({
        id,
        title,
        company,
        place,
        type,
        salary,
        level,
        skills,
        desc,
        venue,
      }),
    ),
    approved: [
      'Chinar Labs',
      'Pir Panjal Systems',
      'Zabarwan Studio',
      'Valley Learning',
    ],
    profile: {
      name: 'Aaliya Mir',
      place: 'Srinagar',
      salary: 20000,
      level: 3,
      skills: 'React, JavaScript, CSS, Python, SQL',
      consent: true,
    },
    applications: [
      {
        id: 0,
        job: 0,
        name: 'Danish Bhat',
        skills: 'React, Git, CSS',
        status: 'Applied',
      },
      {
        id: 1,
        job: 1,
        name: 'Sana Amin',
        skills: 'Figma, Design, HTML',
        status: 'Shortlisted',
      },
      {
        id: 2,
        job: 2,
        name: 'Rahil Shah',
        skills: 'Python, Django, SQL',
        status: 'Viewed',
      },
      {
        id: 3,
        job: 4,
        name: 'Aaliya Mir',
        skills: 'React, JavaScript, CSS, Python, SQL',
        status: 'Viewed',
        mine: true,
      },
    ],
    saved: [],
    alert: { keywords: 'React, Python', place: 'Any district', on: true },
    read: [],
    events: [],
    ads: [],
    answers: [],
  });
  let db = seed(),
    cv = null,
    tab = 'jobs',
    category = 'All roles',
    query = '',
    company = 'All employers',
    employerJob = -1;
  let currentQuizDay,
    openJob = null,
    timer;
  const initials = (s) =>
    escape(
      s
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase(),
    );
  const split = (s) =>
    Array.from(
      new Set(
        s
          .toLowerCase()
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    );
  const norm = (n) => n.toLowerCase().trim();
  const input = (label, name, value, attrs = 'maxlength="72"') =>
    `<label>${label}<input name="${name}" value="${escape(value)}" ${attrs} required></label>`;
  const select = (label, name, values, value) =>
    `<label>${label}<select name="${name}">${values.map((v) => `<option${value === v ? ' selected' : ''}>${escape(v)}</option>`).join('')}</select></label>`;
  function action(label, act, arg = '', style = 'soft', symbol = '') {
    return `<button type="button" class="cp-${style}" data-action="${act}" data-id="${escape(arg)}">${symbol ? icon(symbol, 16) : ''}${label}</button>`;
  }
  const go = (label, t, style = 'soft', sym = '') =>
    action(label, 'tab', t, style, sym);
  function heading(title, sub = '', extra = '') {
    return `<div class="cp-heading"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</div>`;
  }
  const badge = (company) =>
    db.approved.includes(company)
      ? `<span class="cp-verified" aria-label="Verified employer" title="Verified employer in this preview">${icon('verified', 17)}</span>`
      : '';
  const mine = () => db.applications.filter((a) => a.mine);
  const application = (j) => mine().find((a) => a.job === j.id);
  const pay = (j) =>
    money(j.salary) + (j.type === 'Freelance' ? ' / project' : ' / month');
  function match(j) {
    const p = db.profile,
      has = split(p.skills),
      skills = split(j.skills);
    const hits = skills.filter((s) => has.includes(s)).length;
    const score = Math.round((50 * hits) / skills.length);
    const parts = [
      [`${hits} of ${skills.length} skills`, score, 50],
      ['Location', j.place === 'Remote' || j.place === p.place ? 20 : 0, 20],
      ['Education', p.level >= j.level ? 15 : 0, 15],
      [
        j.type === 'Freelance' ? 'Project budget' : 'Monthly pay',
        j.salary >= p.salary ? 15 : 0,
        15,
      ],
    ];
    return { total: parts.reduce((sum, p) => sum + p[1], 0), parts };
  }
  function notices() {
    const { keywords, place, on } = db.alert;
    const found = on
      ? db.jobs.filter(
          (j) =>
            (place === 'Any district' ||
              place === j.place ||
              j.place === 'Remote') &&
            (!split(keywords).length ||
              split(keywords).some((k) =>
                norm([j.title, j.company, j.skills, j.type].join(' ')).includes(
                  k,
                ),
              )),
        )
      : [];
    return [
      ...db.events,
      ...found
        .reverse()
        .map((j) => ({
          id: 'role' + j.id,
          job: j.id,
          title: j.title,
          sub: `${j.company} · ${j.place} · ${pay(j)}`,
        })),
    ];
  }
  const unread = () => notices().filter((n) => !db.read.includes(n.id));
  const datePlus = (n) =>
    new Date(Date.now() + n * 86400000).toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  function mountains() {
    return `<svg class="cp-lake" viewBox="0 0 404 162" aria-hidden="true" preserveAspectRatio="xMaxYMax meet">
      <defs><linearGradient id="fog"><stop stop-color="#094937"/><stop offset=".74" stop-color="#094937" stop-opacity="0"/></linearGradient><linearGradient id="water" x2="0" y2="1"><stop stop-color="#60b595"/><stop offset="1" stop-color="#177965"/></linearGradient></defs>
      <circle cx="271" cy="65" r="31" fill="#ffd997"/>
      <path fill="#5bb793" d="M0 101l56-40 22 4 27-36 63 64 52-33 27 20 63-37 19 6 47-35 35 31v80H0Z"/>
      <path fill="#b1e9cd" d="M76 67l29-38 25 26-13-6 1 11-12-14-8 14-6-5zm256-20 44-33 33 28-24-9 3 13-16-17-16 15 4-10z"/>
      <path fill="#20785e" d="M0 72l56-16 58 27 59-37 41 28 49 27 58-41 13 1 35-19 41 20v52H0Z"/>
      <path fill="#8bd2af" d="M145 64l28-18 26 18-19-5 3 7-13-10-7 7-3-4z"/>
      <path fill="#084638" d="M0 58l75 15 62 25 36-18 68 23 64-9 19-14 32-3 48-19v65H0Z"/>
      <path fill="url(#water)" d="M0 105h405v58H0z"/>
      <g stroke="#b3efd3" opacity=".54" stroke-linecap="round"><path d="M158 115h35m24-3h24m90 16h62m-67 5h30m-132 14h102m-134-8h25m36 15h48m-183-20h46m198 14h35m-85-36h62"/></g>
      <path d="M192 36l6 3 7-5m9-10 5 3 6-4m75-8 5 3 6-3" fill="none" stroke="#c2f4da" stroke-width="2" stroke-linecap="round"/>
      <path d="M222 129q50 5 105-5l-16 13h-71Z" fill="#052f29"/>
      <path d="M225 130q53 7 99-4" stroke="#ffce7d" fill="none" stroke-width="3"/>
      <path d="M253 128v-16h40v16" stroke="#123d32" stroke-width="3" fill="none"/>
      <path d="M245 114l11-8h34l12 8Z" fill="#ffcf7a"/><path d="M250 114h46" stroke="#d7783e" stroke-width="3"/>
      <g fill="#043a2d"><path d="M365 100l11-28h-6l10-21 10 21h-6l11 28h-12v6h-6v-6zm-22 3 8-21h-4l8-16 7 16h-4l9 21h-10v4h-5v-4z"/></g>
      <path fill="url(#fog)" d="M0 0h404v162H0z"/>
    </svg>`;
  }

  function jobCard(j) {
    const { total, parts } = match(j),
      a = application(j),
      saved = db.saved.includes(j.id);
    const featured = db.ads.includes(15) && j.id === 0;
    return `<article class="cp-card cp-job" id="match-${j.id}">
      ${featured ? '<span class="cp-sponsor">Sponsored listing · Preview</span>' : ''}
      <div class="cp-jobhead"><div class="cp-avatar cp-tone${j.id % 5}">${initials(j.company)}</div>
      <div class="cp-grow"><h3>${escape(j.title)}</h3><p class="cp-company">${escape(j.company)} ${badge(j.company)}</p></div>
      <span class="cp-score ${total < 60 ? 'cp-neutral' : ''}">${icon('sparkle', 15)}${total}% match</span></div>
      <div class="cp-meta"><span>${icon('pin', 15)}${escape(j.place)}</span><span>${icon('time', 15)}${j.type}</span><strong>${pay(j)}</strong></div>
      ${j.venue ? `<div class="cp-walk">Walk-in · ${datePlus(j.id + 1)} · 10 am–2 pm IST<br>${escape(j.venue)}</div>` : ''}
      <div class="cp-skills">${j.skills
        .split(',')
        .map(
          (s) =>
            `<span${split(db.profile.skills).includes(norm(s)) ? ' class="cp-has"' : ''}>${escape(s.trim())}</span>`,
        )
        .join('')}</div>
      <details ${openJob === j.id ? 'open' : ''}><summary>Role &amp; match details ${icon('down', 14)}</summary>
        <p>${escape(j.desc)}</p><p>Minimum education · ${levels[j.level]}</p>
        <div class="cp-breakdown">${parts.map(([name, pts, max]) => `<div>${name}<b>${pts}/${max}</b></div>`).join('')}</div>
        <p>Project budgets use your pay target as a minimum per project. Remote work matches every district.</p>
      </details>
      <div class="cp-bottom">
        <button class="cp-icon" data-action="save" data-id="${j.id}" aria-label="${saved ? 'Unsave' : 'Save'} ${escape(j.title)}" aria-pressed="${saved}">${icon('save')}</button>
        ${action('Poster', 'poster', j.id, 'quiet', 'share')}
        ${a ? go(a.status, 'tracker', 'soft', 'tick') : action('Apply in 1 tap', 'apply', j.id, 'solid', 'next')}
      </div>
    </article>`;
  }
  function jobs() {
    let list = db.jobs
      .filter((j) => {
        if (
          query &&
          !norm(
            [j.company, j.title, j.skills, j.type, j.place].join(' '),
          ).includes(norm(query))
        )
          return false;
        if (category === 'All roles') return true;
        if (category === 'Walk-ins') return !!j.venue;
        if (category === 'Saved') return db.saved.includes(j.id);
        return (
          j.type === (category === 'Internships' ? 'Internship' : category)
        );
      })
      .sort(
        (a, b) =>
          (db.ads.includes(15) ? Number(b.id === 0) - Number(a.id === 0) : 0) ||
          match(b).total - match(a).total,
      );
    const recommended = db.jobs.filter((j) => match(j).total >= 75).length;
    const p = db.profile,
      applications = mine(),
      viewed = applications.filter((a) => a.status !== 'Applied').length;
    return `<section class="cp-hero">${mountains()}<div><div class="cp-kicker">${icon('sparkle', 16)} MATCHED TO YOUR PROFILE</div>
      <h2>${recommended ? `${recommended} strong ${recommended === 1 ? 'match' : 'matches'} for you` : 'Find your next role'}</h2>
      <p>${escape(p.place)} · ${levels[p.level]} · ${money(p.salary)}+ target</p>
      ${go('Edit profile', 'profile', 'glass', 'profile')}</div>
    </section>
    <div class="cp-cols">
    <div class="cp-stack">
      <form class="cp-search" id="jobsearch" role="search">${icon('search', 20)}<input type="search" placeholder="Search job, skill or district" name="q" maxlength="65" value="${escape(query)}" aria-label="Search job, skill or district">
      ${query ? action('Clear', 'clear', '', 'quiet') : ''}<button class="cp-solid">Search</button></form>
      <div class="cp-filters">${categories.map((cat) => `<button data-action="filter" data-id="${cat}" aria-pressed="${category === cat}">${cat}${cat === 'Saved' ? ` (${db.saved.length})` : ''}</button>`).join('')}</div>
      <div class="cp-between"><h3>${list.length} ${list.length === 1 ? 'opening' : 'openings'}</h3><span class="cp-note">Best matches first</span></div>
      ${list.length ? list.map((j, i) => jobCard(j) + (i === 0 ? promos() : '')).join('') : `<section class="cp-card cp-stack"><h3>${category === 'Saved' ? 'No saved jobs here yet' : 'No matching roles'}</h3><p>${category === 'Saved' ? 'Use the bookmark on a job card to save it here.' : 'Try another skill or district.'}</p>${action('Show all roles', 'clear')}</section>`}
    </div>
    <aside class="cp-stack">
      <section class="cp-card cp-stack"><div class="cp-jobhead"><span class="cp-avatar cp-tone0">${initials(p.name)}</span><div><h3>${escape(p.name)}</h3><p>Candidate profile</p></div></div>
      <div class="cp-metrics">${[
        [applications.length, 'Applied'],
        [viewed, 'Viewed'],
        [
          applications.filter((a) => stages.indexOf(a.status) >= 2).length,
          'Shortlisted',
        ],
      ]
        .map(([n, l]) => `<div><b>${n}</b>${l}</div>`)
        .join('')}</div>
      ${go('Track applications', 'tracker', 'soft', 'tracker')}</section>
      <section class="cp-card cp-stack">${heading('Your alerts', db.alert.on ? `${escape(db.alert.keywords || 'All keywords')} · ${escape(db.alert.place)}` : 'Job alerts paused')}
      ${unread()
        .slice(0, 2)
        .map(
          (n) =>
            `<button class="cp-alert" data-action="notice" data-id="${n.id}"><b>${escape(n.title)}</b><span>${escape(n.sub)}</span></button>`,
        )
        .join('')}
      ${go('Manage alerts', 'alerts', 'soft', 'alerts')}</section>
      <section class="cp-card cp-stack cp-hint"><h3>${icon('learn', 20)} Exam prep</h3><p>Try today’s three-question quiz or browse past papers.</p>${go('Start learning', 'learn', 'quiet', 'next')}</section>
    </aside></div>`;
  }
  function profile() {
    const p = db.profile;
    return `<div class="cp-cols"><form id="profile" class="cp-stack cp-card">
    ${heading('Candidate profile', 'Edit this example to change the job matches. Use fictional details.')}
    ${input('Display name', 'name', p.name, 'maxlength="48"')}
    <div class="cp-pair">${select('Preferred district', 'place', districts, p.place)}${select('Highest qualification', 'level', levels, levels[p.level])}</div>
    ${input('Target monthly pay (₹)', 'salary', p.salary, 'type="number" min="0" max="10000000" step="1"')}
    ${input('Skills separated by commas', 'skills', p.skills, 'maxlength="160"')}
    <div class="cp-box"><h3>${icon('file', 19)} CV for one-tap applications</h3><p>Only this open preview can use the file. Choose a sample PDF up to 5 MB.</p>
    <div class="cp-file">${cv ? `${escape(cv.name)} ${action('Remove', 'removeCV', '', 'quiet', 'close')}` : 'Sample CV · Generated from your profile'}</div>
    <label class="cp-upload">Choose a PDF<input type="file" id="sampleCV" accept="application/pdf,.pdf"></label></div>
    <label class="cp-check"><input name="consent" type="checkbox" ${p.consent ? 'checked' : ''}><span>Let sample employers view my skills and CV only for jobs I apply to.</span></label>
    <p>Switch off to hide your CV and skills from every sample application. Your display name remains visible.</p>
    <button class="cp-solid">Save profile &amp; see matches</button></form>
    <aside class="cp-card cp-stack"><h3>How matches work</h3>
    ${[
      ['Skills in common', 50],
      ['Preferred district or remote', 20],
      ['Qualification', 15],
      ['Pay target', 15],
    ]
      .map(
        ([f, n]) =>
          `<div><div class="cp-between">${f}<b>${n}%</b></div><div class="cp-meter"><i style="width:${n}%"></i></div></div>`,
      )
      .join('')}
    <p>Scores of 75% and above count as strong matches. You can apply to any sample role.</p></aside></div>`;
  }
  function tracker() {
    return `<div class="cp-stack">${heading('Application tracker', 'Follow a sample application from first view to hiring.', go('Explore jobs', 'jobs', 'soft', 'jobs'))}
    ${
      mine().length
        ? mine()
            .map((a) => {
              const j = db.jobs[a.job];
              return `<section class="cp-card cp-stack"><div class="cp-jobhead"><span class="cp-avatar cp-tone${j.id % 5}">${initials(j.company)}</span><div class="cp-grow"><h3>${escape(j.title)}</h3><p>${escape(j.company)} · ${escape(j.place)}</p></div><span class="cp-score">${a.status}</span></div>
      <ol class="cp-progress">${stages.map((s, i) => `<li ${i <= stages.indexOf(a.status) ? 'class="cp-passed"' : ''}><span>${i <= stages.indexOf(a.status) ? icon('tick', 14) : i + 1}</span>${s}</li>`).join('')}</ol>
      ${a.status === 'Interview' ? `<div class="cp-walk">Sample video interview · ${datePlus(2)} at 11 am IST</div>` : ''}
      <div class="cp-between">${action('View as employer', 'employerJob', j.id, 'soft', 'employers')}${action('Withdraw', 'withdraw', a.id, 'quiet')}</div></section>`;
            })
            .join('')
        : '<section class="cp-card">Apply to a role in Explore to start tracking it.</section>'
    }</div>`;
  }
  function alerts() {
    const a = db.alert;
    return `<div class="cp-cols"><section class="cp-stack">${heading('Alert inbox', 'Job matches and application updates stay inside this preview.', unread().length ? action('Mark all read', 'read', '', 'soft', 'tick') : '')}
    ${
      notices()
        .map(
          (
            n,
          ) => `<button class="cp-card cp-notice ${db.read.includes(n.id) ? '' : 'cp-new'}" data-action="notice" data-id="${n.id}">
      ${icon('alerts', 21)}<span class="cp-grow"><strong>${escape(n.title)}</strong><span>${escape(n.sub)}</span></span>${icon('next')}</button>`,
        )
        .join('') ||
      '<div class="cp-card">No alerts yet. Change the filters or create a matching role in Employers.</div>'
    }
    </section><form class="cp-card cp-stack" id="alerts">${heading('Alert settings', 'Match any keyword in a job title, company, type or skill.')}
    <label class="cp-check"><input type="checkbox" name="on" ${a.on ? 'checked' : ''}>Enable preview job alerts</label>
    <label>Keywords separated by commas<input name="keywords" value="${escape(a.keywords)}" placeholder="Leave empty for all roles" maxlength="120"></label>
    ${select('Location', 'place', ['Any district', ...districts], a.place)}
    <p>Remote jobs match every district. Status updates always appear here.</p>
    <button class="cp-solid">Update alerts</button></form></div>`;
  }
  const sources = [
    'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2133723&lang=1&reg=3',
    'https://www.isro.gov.in/media_isro/pdf/Annexure_Achievements_during_FY_2025_2026.pdf',
    'https://www.isro.gov.in/Mission_GSLVF16_NISAR.html',
    'https://www.icc-cricket.com/tournaments/womens-cricket-worldcup-2025/news/live-india-south-africa-eye-maiden-title-at-cwc25-final',
  ];
  const questions = [
    [
      'Which bridge in J&K became India’s first cable-stayed railway bridge?',
      ['Chenab', 'Anji Khad', 'Pamban'],
      1,
      'The Anji bridge forms part of the Kashmir rail link.',
      0,
    ],
    [
      'Which astronaut visited the International Space Station on Axiom-4?',
      ['Rakesh Sharma', 'Kalpana Chawla', 'Shubhanshu Shukla'],
      2,
      'Shukla was the first Indian astronaut to board the ISS.',
      1,
    ],
    [
      'Which team won the 2025 Women’s Cricket World Cup?',
      ['India', 'South Africa', 'Australia'],
      0,
      'India beat South Africa by 52 runs in the final.',
      3,
    ],
    [
      'Which two agencies developed NISAR?',
      ['ESA and ISRO', 'NASA and ISRO', 'NASA and JAXA'],
      1,
      'NISAR is a joint Earth observation mission using radar.',
      2,
    ],
    [
      'Which river does the high railway arch bridge in Reasi cross?',
      ['Chenab', 'Jhelum', 'Ravi'],
      0,
      'The Chenab Rail Bridge connects two sides of a deep gorge in Reasi district.',
      0,
    ],
    [
      'What did the SpaDeX mission demonstrate in 2025?',
      ['Solar imaging', 'Lunar drilling', 'Docking in orbit'],
      2,
      'India became the fourth country to demonstrate space docking.',
      1,
    ],
    [
      'Which launch vehicle carried NISAR?',
      ['PSLV-C60', 'GSLV-F16', 'SSLV-D3'],
      1,
      'ISRO launched NISAR from Sriharikota in July 2025.',
      2,
    ],
    [
      'Which town was connected to Srinagar by the Vande Bharat service announced in June 2025?',
      ['Katra', 'Poonch', 'Doda'],
      0,
      'The service runs between Shri Mata Vaishno Devi Katra and Srinagar.',
      0,
    ],
  ];
  function link(url, title, desc) {
    return `<a class="cp-resource" href="${escape(url)}" target="_blank" rel="noopener noreferrer"><div><b>${title}</b><p>${desc}</p></div>${icon('external')}</a>`;
  }
  function daily() {
    const day = Math.floor((Date.now() + 19800000) / 86400000);
    if (currentQuizDay !== day) {
      currentQuizDay = day;
      db.answers = [];
    }
    return [0, 1, 2].map((n) => questions[(day * 3 + n) % questions.length]);
  }
  function learn() {
    const paper = daily(),
      n = db.answers.length,
      score = db.answers.filter((a, i) => a === paper[i][2]).length;
    return `<div class="cp-stack">${heading('Learn & prepare', 'Exam resources and student opportunities. Official links need internet.')}
    <div class="cp-cols"><section class="cp-card cp-stack">
    <div class="cp-between"><span class="cp-score">${icon('learn')} Daily current affairs</span><b>${datePlus(0)}</b></div><h3>${n === 3 ? `You scored ${score} out of 3` : `Question ${n + 1} of 3`}</h3>
    <div class="cp-meter"><i style="width:${(100 * n) / 3}%"></i></div>
    ${paper
      .map(([q, opts, right, why, src], i) =>
        i > n
          ? ''
          : i < n
            ? `<div class="cp-box"><h4>${q}</h4><p><strong>${db.answers[i] === right ? 'Correct' : 'Your answer was ' + opts[db.answers[i]] + ' · Correct answer'} · ${opts[right]}</strong></p><p>${why}</p><a href="${escape(sources[src])}" target="_blank" rel="noopener noreferrer">Source ${icon('external', 14)}</a></div>`
            : `<h3>${q}</h3>${opts.map((o, k) => action(o, 'answer', k, 'choice')).join('')}`,
      )
      .join('')}
    ${n === 3 ? action('Try again', 'retry', '', 'soft') : ''}<p>Practice set · Questions rotate daily at midnight IST.</p>
    </section><aside class="cp-stack"><section class="cp-card cp-stack"><h3>Previous exam papers</h3>
    ${link('https://www.jkssb.nic.in/QP.html', 'JKSSB', 'Recruitment papers')}
    ${link('https://jkpsc.nic.in/static/forms/Old_questionPapers.html', 'JKPSC', 'Combined Competitive and more')}
    ${link('https://gate2026.iitg.ac.in/download.html', 'GATE', 'Year-wise question papers')}</section>
    <section class="cp-card cp-stack"><h3>Scholarships & internships</h3>
    ${link('https://scholarships.gov.in/Students', 'National Scholarship Portal', 'Explore schemes and applications')}
    ${link('https://internship.aicte-india.org/', 'AICTE Internship Portal', 'Browse student opportunities')}
    ${action('View local internships', 'jump', 'Internships', 'soft', 'jobs')}</section></aside></div></div>`;
  }

  function employers() {
    const allCompanies = [
      'All employers',
      ...new Set(db.jobs.map((j) => j.company)),
    ];
    const jobs = db.jobs.filter(
      (j) => company === 'All employers' || j.company === company,
    );
    const applicants = db.applications.filter(
      (a) =>
        (employerJob === -1 || a.job === employerJob) &&
        jobs.some((j) => j.id === a.job),
    );
    return `<div class="cp-stack">${heading('Employer dashboard', 'Review sample applicants and try changing a status.', action('Add sample job', 'newJob', '', 'solid', 'plus'))}
    <div class="cp-card cp-pair">${select('Sample employer', 'employer', allCompanies, company)}
    <label>Job opening<select name="opening"><option value="-1">All openings</option>${jobs.map((j) => `<option value="${j.id}" ${employerJob === j.id ? 'selected' : ''}>${escape(j.title)}</option>`).join('')}</select></label></div>
    <div class="cp-between"><h3>${applicants.length} ${applicants.length === 1 ? 'application' : 'applications'}</h3>${go('Candidate tracker', 'tracker', 'quiet', 'next')}</div>
    <div class="cp-grid">${
      applicants
        .map((a) => {
          const j = db.jobs[a.job],
            allowed = !a.mine || db.profile.consent,
            name = a.mine ? db.profile.name : a.name;
          return `<article class="cp-card cp-stack">
      <div class="cp-jobhead"><span class="cp-avatar cp-tone${a.id % 5}">${initials(name)}</span><div class="cp-grow"><h3>${escape(name)}</h3><p>${escape(j.title)} · ${escape(j.company)}</p></div>${a.mine ? '<span class="cp-score">You</span>' : ''}</div>
      <div class="cp-box"><p>${allowed ? escape(a.mine ? db.profile.skills : a.skills) : 'This candidate has kept their CV and skills private.'}</p>
      ${allowed ? action(native ? 'View CV' : 'Download CV', 'cv', a.id, 'quiet', 'file') : ''}</div>
      <div class="cp-between"><label>Application status<select data-app="${a.id}" name="stage">${stages.map((s) => `<option ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      ${stages.indexOf(a.status) < 2 ? action('Shortlist', 'shortlist', a.id, 'soft', 'tick') : a.status === 'Hired' ? '<span class="cp-score">Hired</span>' : action(a.status === 'Shortlisted' ? 'Invite to interview' : 'Mark hired', 'nextStage', a.id, 'soft', 'tick')}</div>
      </article>`;
        })
        .join('') ||
      `<div class="cp-card cp-stack"><h3>No applicants yet</h3><p>Use the candidate view to apply for this role.</p>${employerJob === -1 ? go('Explore jobs', 'jobs') : action('Open role', 'job', employerJob, 'solid', 'jobs')}</div>`
    }</div></div>`;
  }
  function newJob() {
    modal(
      'Add a sample job',
      `<form id="newJob" class="cp-stack"><p>Only visible in this preview. No payment or public listing.</p>${input('Job title', 'title', 'React developer', 'maxlength="52"')}${input('Fictional employer', 'company', 'Dalgate Digital', 'maxlength="40"')}
    <div class="cp-pair">${select('Location', 'place', [...districts, 'Remote'], 'Srinagar')}${select('Type', 'type', ['Full-time', 'Part-time', 'Freelance', 'Internship'], 'Full-time')}</div>
    ${input('Monthly pay or project budget (₹)', 'salary', 35000, 'type="number" min="1" max="10000000"')}
    ${select('Minimum education', 'level', levels, 'Graduate')}
    ${input('Skills separated by commas', 'skills', 'React, CSS, JavaScript', 'maxlength="120"')}
    ${input('Role summary', 'desc', 'Build web apps for local businesses.', 'maxlength="240"')}
    <button class="cp-solid">Create in preview</button></form>`,
    );
  }
  const promotionTypes = [
    [
      'Sponsored listings',
      'Place Chinar Labs first with a sponsor label.',
      350,
    ],
    ['Coaching & business banners', 'Feature a sample coaching centre.', 1200],
    ['College partnerships', 'Highlight a campus internship drive.', 2500],
    [
      'Display ad space',
      'Reserve a sample ad slot without loading an ad network.',
      500,
    ],
  ];
  function promos() {
    return db.ads
      .filter((i) => i !== 15)
      .map(
        (i) =>
          `<section class="cp-card cp-stack cp-hint"><span class="cp-sponsor">Sponsored · Preview</span><h3>${['Valley Coaching · Exam practice', 'Campus recruitment · J&K', 'Display ad space'][i - 16]}</h3>${i === 16 ? go('Explore exam prep', 'learn', 'quiet', 'next') : i === 17 ? action('See internships', 'jump', 'Internships', 'quiet', 'next') : '<p>Sample placement for website and mobile ads.</p>'}</section>`,
      )
      .join('');
  }
  function admin() {
    const companies = Array.from(new Set(db.jobs.map((j) => j.company)));
    const base = db.jobs.length * 99;
    const potential =
      base + db.ads.reduce((total, i) => total + promotionTypes[i - 15][2], 0);
    const count = [
      ['Sample listing revenue', money(base)],
      ['Openings', db.jobs.length],
      ['Employers', companies.length],
      ['Applications', db.applications.length],
    ];
    return `<div class="cp-stack">${heading('Admin overview', 'Fictional activity only. No access to live accounts, jobs or revenue.')}
    <div class="cp-kpis">${count.map(([k, n]) => `<div class="cp-card"><p>${k}</p><b>${n}</b></div>`).join('')}</div>
    <div class="cp-cols"><section class="cp-card cp-stack">${heading('Revenue simulator', 'Try optional placements in Explore. All prices below are examples.')}
    <div class="cp-box cp-total"><p>Illustrative total</p><strong>${money(potential)}</strong><p>${db.jobs.length} sample posts × ₹99 + ${money(potential - base)} in optional placements</p></div>
    ${promotionTypes.map(([name, detail, cost], i) => `<label class="cp-check cp-promo"><input type="checkbox" data-ad="${i + 15}" ${db.ads.includes(i + 15) ? 'checked' : ''}><span><strong>${name}</strong><span>${detail}</span></span><b>${money(cost)}</b></label>`).join('')}
    ${action('Preview feed', 'clear', '', 'soft', 'jobs')}</section>
    <aside class="cp-stack"><section class="cp-card cp-stack"><h3>Employer verification</h3><p>Toggle a badge on sample job cards.</p>
    ${companies.map((c, i) => `<label class="cp-check cp-promo"><input type="checkbox" data-company="${i}" ${db.approved.includes(c) ? 'checked' : ''}><span>${escape(c)} ${badge(c)}</span></label>`).join('')}</section>
    <section class="cp-card cp-stack"><h3>Hiring activity</h3>${stages
      .map((stage) => {
        const n = db.applications.filter((a) => a.status === stage).length;
        return `<div><div class="cp-between">${stage}<b>${n}</b></div><div class="cp-meter"><i style="width:${(100 * n) / Math.max(1, db.applications.length)}%"></i></div></div>`;
      })
      .join('')}</section></aside></div></div>`;
  }
  function selection() {
    return (
      'JK Stream · My picks\n' +
      [...picks]
        .sort((a, b) => a - b)
        .map((i) => `• ${ideas[i][0]}`)
        .join('\n')
    );
  }
  function myPicks() {
    return `<div class="cp-stack">${heading('My picks', 'Select the features you want to keep. Nothing is published or sent automatically.', go('Back to jobs', 'jobs', 'soft', 'jobs'))}
    <div class="cp-card cp-between cp-pickbar"><strong>${picks.size} of ${ideas.length} selected</strong><div class="cp-actions">
    ${action(picks.size === ideas.length ? 'Clear picks' : 'Select all', 'all', '', 'quiet')}
    <button class="cp-solid" data-action="copy" ${picks.size ? '' : 'disabled'}>${icon(native ? 'share' : 'copy', 17)} ${native ? 'Share picks' : 'Copy picks'}</button></div></div>
    <div class="cp-grid">${ideas
      .map(
        (
          [name, t, desc],
          i,
        ) => `<div class="cp-card cp-pick ${picks.has(i) ? 'cp-chosen' : ''}">
    <label class="cp-check"><input type="checkbox" data-pick="${i}" ${picks.has(i) ? 'checked' : ''}><span><strong>${name}</strong><span>${desc}</span></span></label>
    <button class="cp-quiet" data-action="see" data-id="${i}" aria-label="Try ${name}">Try ${icon('next', 15)}</button></div>`,
      )
      .join('')}</div>
    <div class="cp-between"><p>Only your picks are saved on this device. Reloading clears the sample activity and CV.</p>${action('Reset preview', 'reset', '', 'quiet')}</div></div>`;
  }
  const views = {
    jobs,
    profile,
    tracker,
    alerts,
    learn,
    employers,
    admin,
    picks: myPicks,
  };
  root.innerHTML = `<div class="cp-content"></div><dialog aria-labelledby="cp-title"></dialog><div role="status" class="cp-toast" hidden></div>`;
  const content = root.querySelector('.cp-content'),
    dialog = root.querySelector('dialog'),
    toast = root.querySelector('.cp-toast');
  function say(text) {
    (dialog.open ? dialog : root).append(toast);
    clearTimeout(timer);
    toast.textContent = text;
    toast.hidden = false;
    timer = setTimeout(() => (toast.hidden = true), 3100);
  }
  dialog.addEventListener('close', () => {
    root.append(toast);
  });
  function render(top = false) {
    const n = unread().length;
    const horizontal = content.querySelector('.cp-nav')?.scrollLeft || 0;
    const filters = content.querySelector('.cp-filters')?.scrollLeft || 0;
    const active = document.activeElement;
    const keep = active?.closest('#career-preview')
      ? [
          'data-action',
          'data-id',
          'data-pick',
          'data-ad',
          'data-company',
          'data-app',
          'name',
        ]
          .map((k) =>
            active.hasAttribute(k)
              ? `[${k}="${CSS.escape(active.getAttribute(k))}"]`
              : '',
          )
          .join('')
      : '';
    const scrollY = window.scrollY;
    content.innerHTML = `<div class="cp-top"><div class="cp-brand"><span>${icon('layers', 23)}</span><div><h1>Career preview</h1><p>Sample data · No real applications or charges</p></div></div>
      <button data-action="tab" data-id="picks" class="cp-picks" aria-pressed="${tab === 'picks'}">${icon('picks', 17)} My picks <strong>${picks.size}</strong></button></div>
    <nav class="cp-nav" aria-label="Career preview">${Object.entries(tabs)
      .map(
        ([id, title]) =>
          `<button type="button" data-action="tab" data-id="${id}" ${tab === id ? 'aria-current="page"' : ''}>${icon(id)}${title}${id === 'alerts' && n ? `<b>${n}</b>` : ''}</button>`,
      )
      .join('')}</nav>
    <div class="cp-view">${views[tab]()}</div>`;
    const nav = content.querySelector('.cp-nav'),
      item = nav.querySelector('[aria-current]');
    nav.scrollLeft = horizontal;
    const bar = content.querySelector('.cp-filters');
    if (bar) bar.scrollLeft = filters;
    if (top) {
      if (item) nav.scrollLeft = item.offsetLeft - nav.offsetLeft - 14;
      if (bar)
        bar.scrollLeft =
          bar.querySelector('[aria-pressed=true]').offsetLeft -
          bar.offsetLeft -
          14;
      window.scrollTo(0, 0);
    } else {
      if (keep) content.querySelector(keep)?.focus({ preventScroll: true });
      window.scrollTo(0, scrollY);
    }
  }
  function show(t) {
    if (!views[t]) return;
    if (dialog.open) dialog.close();
    openJob = null;
    tab = t;
    render(true);
  }
  function showJob(id) {
    query = '';
    category = 'All roles';
    openJob = id;
    tab = 'jobs';
    render(true);
    root.querySelector('#match-' + id)?.scrollIntoView({ block: 'center' });
  }
  function modal(title, body) {
    root.append(toast);
    dialog.innerHTML = `<div class="cp-stack"><div class="cp-between"><h2 id="cp-title">${escape(title)}</h2><button type="button" data-action="close" class="cp-icon" aria-label="Close">${icon('close')}</button></div>${body}</div>`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function storePicks() {
    let fail = false;
    try {
      if (native) tell('save', [...picks]);
      else localStorage.setItem(key, JSON.stringify([...picks]));
    } catch {
      fail = true;
    }
    render();
    if (fail) say('Storage unavailable. Copy your choices before closing.');
  }
  async function copyText(text) {
    if (native) {
      tell('share', text);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      say('Copied to clipboard');
    } catch {
      modal(
        'Copy this text',
        `<textarea readonly rows="9">${escape(text)}</textarea>`,
      );
      dialog.querySelector('textarea').select();
    }
  }
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = name;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  function stage(a, status) {
    if (!a || !stages.includes(status) || a.status === status) return;
    a.status = status;
    if (a.mine) {
      const j = db.jobs[a.job];
      db.events.unshift({
        id: 'update' + a.id + '-' + Date.now(),
        job: j.id,
        title: `${status} · ${j.title}`,
        sub:
          j.company +
          (status === 'Interview'
            ? ` · ${datePlus(2)} at 11 am IST`
            : ' · Application update'),
        application: a.id,
      });
    }
    render();
    say(a.mine ? 'Updated in Tracker and Alerts' : 'Applicant status updated');
  }
  function displayCV(a) {
    if (!a || (a.mine && !db.profile.consent)) return;
    if (a.status === 'Applied') stage(a, 'Viewed');
    const p = a.mine ? db.profile : a;
    if (a.mine && cv) {
      if (native) {
        const reader = new FileReader();
        reader.onload = () => tell('pdf', String(reader.result).split(',')[1]);
        reader.onerror = () => say('Could not read the selected file');
        reader.readAsDataURL(cv);
      } else saveBlob(cv, 'preview-cv.pdf');
      return;
    }
    const text = `${p.name}\nJK Stream · Sample CV\n\nRole of interest\n${db.jobs[a.job].title}\n\nSkills\n${p.skills}\n\nQualification\n${levels[p.level ?? 3]}\n\nLocation\n${p.place || db.jobs[a.job].place}`;
    if (native) modal('Sample CV', `<pre>${escape(text)}</pre>`);
    else
      saveBlob(
        new Blob([text], { type: 'text/plain;charset=utf-8' }),
        'sample-cv.txt',
      );
  }
  const posterLink = (j) =>
    'https://jkstream.vercel.app/preview' +
    (j.id < examples.length ? '?job=' + j.id : '');
  function poster(j) {
    const qr = qrcode(0, 'M');
    qr.addData(posterLink(j));
    qr.make();
    modal(
      'Job poster',
      `<canvas width="900" height="1040" aria-label="Sample poster for ${escape(j.title)}"></canvas>
      <p>QR opens ${j.id < examples.length ? 'this sample job' : 'the preview home because this role is local'}.</p>
      ${action(native ? 'Share sample text' : 'Download PNG', 'download', j.id, 'solid', 'share')}
      ${action(native ? 'Share preview link' : 'Copy preview link', 'link', j.id, 'soft', 'copy')}`,
    );
    const ctx = dialog.querySelector('canvas').getContext('2d');
    ctx.fillStyle = '#074735';
    ctx.fillRect(0, 0, 900, 1040);
    ctx.fillStyle = '#b9efc5';
    ctx.beginPath();
    ctx.arc(850, 80, 134, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#278065';
    ctx.beginPath();
    ctx.arc(870, 95, 94, 0, 2 * Math.PI);
    ctx.fill();
    const line = (str, y, size, color = '#fff') => {
      ctx.fillStyle = color;
      ctx.font = `bold ${size}px sans-serif`;
      ctx.fillText(str, 62, y, 776);
    };
    line('JK Stream', 100, 52);
    line('PREVIEW   /   FICTIONAL VACANCY', 186, 27, '#b9efc5');
    line(j.title, 324, 76);
    line(j.company, 398, 47, '#b9efc5');
    line(`${j.place}  ·  ${j.type}`, 494, 38);
    line(pay(j), 564, 46, '#ffe497');
    ctx.fillStyle = '#eef9ef';
    ctx.fillRect(36, 662, 828, 337);
    const count = qr.getModuleCount(),
      scale = Math.floor(300 / (count + 8)),
      left = 695 - (count * scale) / 2;
    ctx.fillStyle = '#073d32';
    for (let y = 0; y < count; y++)
      for (let x = 0; x < count; x++)
        if (qr.isDark(y, x))
          ctx.fillRect(
            Math.floor(left + x * scale),
            Math.floor(830 - (count * scale) / 2 + y * scale),
            scale,
            scale,
          );
    line('Scan to explore', 810, 39, '#073d32');
    line('Demo only · No hiring', 864, 30, '#23614c');
  }

  root.addEventListener('click', (e) => {
    const anchor = e.target.closest('a');
    if (anchor && native) {
      e.preventDefault();
      tell('link', anchor.href);
      return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action: act, id } = btn.dataset,
      i = Number(id),
      j = db.jobs[i],
      a = db.applications.find((row) => row.id === i);
    switch (act) {
      case 'tab':
        show(id);
        break;
      case 'filter':
        category = id;
        openJob = null;
        render();
        break;
      case 'clear':
      case 'jump':
        category = id || 'All roles';
        query = '';
        show('jobs');
        break;
      case 'job':
        showJob(i);
        break;
      case 'close':
        dialog.close();
        break;
      case 'save':
        db.saved = db.saved.includes(i)
          ? db.saved.filter((n) => n !== i)
          : [...db.saved, i];
        render();
        say(
          db.saved.includes(i)
            ? 'Saved in Preview'
            : 'Removed from Preview saved jobs',
        );
        break;
      case 'apply':
        if (!j || application(j)) return;
        db.applications.unshift({
          mine: true,
          id: Math.max(0, ...db.applications.map((x) => x.id)) + 1,
          job: i,
          status: 'Applied',
        });
        render();
        modal(
          'Sample application sent',
          `<p>${escape(j.title)} · ${escape(j.company)}</p><p>Only the preview employer can see this application. ${db.profile.consent ? 'Your sample profile and CV are available.' : 'Your skills and CV are hidden.'}</p>${go('Track application', 'tracker', 'solid', 'tracker')}${action('View as employer', 'employerJob', i, 'soft', 'employers')}`,
        );
        break;
      case 'employerJob':
        employerJob = i;
        company = j.company;
        show('employers');
        break;
      case 'withdraw':
        if (a?.mine)
          modal(
            'Withdraw application?',
            `<p>${escape(db.jobs[a.job].title)} will be removed from the tracker and employer dashboard.</p>${action('Confirm withdrawal', 'remove', i, 'solid')}${action('Cancel', 'close')}`,
          );
        break;
      case 'remove':
        if (a?.mine) {
          db.applications = db.applications.filter((r) => r !== a);
          db.events = db.events.filter((n) => n.application !== i);
          dialog.close();
          render();
          say('Sample application withdrawn');
        }
        break;
      case 'shortlist':
        stage(a, 'Shortlisted');
        break;
      case 'nextStage':
        stage(a, stages[stages.indexOf(a.status) + 1]);
        break;
      case 'cv':
        displayCV(a);
        break;
      case 'removeCV':
        cv = null;
        root.querySelector('#sampleCV').value = '';
        root.querySelector('.cp-file').textContent =
          'Sample CV · Generated from your profile';
        break;
      case 'newJob':
        newJob();
        break;
      case 'notice': {
        const n = notices().find((n) => n.id === id);
        if (!n) return;
        if (!db.read.includes(id)) db.read.push(id);
        if (n.application) show('tracker');
        else showJob(n.job);
        break;
      }
      case 'read':
        db.read = notices().map((n) => n.id);
        render();
        break;
      case 'answer':
        if (db.answers.length < 3) {
          db.answers.push(i);
          render();
          root
            .querySelector('.cp-choice')
            ?.scrollIntoView({ block: 'nearest' });
        }
        break;
      case 'retry':
        db.answers = [];
        render(true);
        break;
      case 'all':
        picks = new Set(
          picks.size === ideas.length ? [] : ideas.map((_, idx) => idx),
        );
        storePicks();
        break;
      case 'see': {
        const [, dest, , filter] = ideas[i];
        if (dest === 'jobs') {
          category = filter || 'All roles';
          query = '';
        }
        show(dest);
        if (i === 13) poster(db.jobs[0]);
        if (i >= 15)
          root
            .querySelector(`[data-ad="${i}"]`)
            .closest('label')
            .scrollIntoView({ block: 'center' });
        if (i === 8 || i === 9)
          root
            .querySelectorAll('.cp-resource')
            [i === 8 ? 3 : 0].scrollIntoView({ block: 'center' });
        break;
      }
      case 'copy':
        if (picks.size) copyText(selection());
        break;
      case 'reset':
        modal(
          'Reset this preview?',
          `<p>Clear your picks, sample CV, applications and other changes.</p>${action('Clear preview', 'confirm', '', 'solid')}${action('Cancel', 'close')}`,
        );
        break;
      case 'confirm':
        db = seed();
        cv = null;
        picks.clear();
        query = '';
        category = 'All roles';
        company = 'All employers';
        employerJob = -1;
        show('jobs');
        storePicks();
        say('Preview reset');
        break;
      case 'poster':
        poster(j);
        break;
      case 'download':
        if (native)
          tell(
            'share',
            `JK Stream · Sample only\n${j.title} at ${j.company}\n${j.place} · ${pay(j)}\n${posterLink(j)}`,
          );
        else
          dialog
            .querySelector('canvas')
            .toBlob((blob) =>
              blob
                ? saveBlob(blob, 'JK-Stream-sample.png')
                : say('Could not create the poster'),
            );
        break;
      case 'link':
        copyText(posterLink(j));
        break;
    }
  });
  root.addEventListener('change', async (e) => {
    const el = e.target,
      { pick, company: org, ad, app } = el.dataset;
    if (pick !== undefined) {
      if (el.checked) picks.add(+pick);
      else picks.delete(+pick);
      storePicks();
    } else if (app !== undefined) {
      stage(
        db.applications.find((a) => a.id === +app),
        el.value,
      );
    } else if (org !== undefined) {
      const c = Array.from(new Set(db.jobs.map((j) => j.company)))[+org];
      db.approved = el.checked
        ? [...db.approved, c]
        : db.approved.filter((v) => v !== c);
      render();
      say('Sample employer badge updated');
    } else if (ad !== undefined) {
      db.ads = el.checked ? [...db.ads, +ad] : db.ads.filter((v) => v !== +ad);
      render();
    } else if (el.name === 'employer') {
      company = el.value;
      employerJob = -1;
      render();
    } else if (el.name === 'opening') {
      employerJob = +el.value;
      render();
    } else if (el.id === 'sampleCV') {
      const file = el.files[0];
      if (!file) return;
      try {
        if (
          file.size > 5 * 1024 * 1024 ||
          !file.name.toLowerCase().endsWith('.pdf') ||
          (await file.slice(0, 5).text()) !== '%PDF-'
        )
          throw Error();
        if (!el.isConnected || el.files[0] !== file) return;
        cv = file;
        root.querySelector('.cp-file').innerHTML =
          `${escape(cv.name)} ${action('Remove', 'removeCV', '', 'quiet', 'close')}`;
        say('Sample PDF attached on this device');
      } catch {
        el.value = '';
        say('Choose a valid PDF up to 5 MB');
      }
    }
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target,
      values = Object.fromEntries(new FormData(form));
    for (const el of form.querySelectorAll('input[required]')) {
      if (
        !el.value.trim() ||
        (el.name === 'skills' && !split(el.value).length)
      ) {
        el.setCustomValidity('Enter a value here.');
        el.reportValidity();
        el.oninput = () => el.setCustomValidity('');
        return;
      }
      values[el.name] = el.value.trim();
    }
    if (form.id === 'jobsearch') {
      query = values.q.trim();
      openJob = null;
      render();
    } else if (form.id === 'alerts') {
      db.alert = { ...values, on: !!values.on };
      render(true);
      say('Preview alerts updated');
    } else if (form.id === 'profile') {
      db.profile = {
        ...values,
        level: levels.indexOf(values.level),
        salary: +values.salary,
        consent: !!values.consent,
      };
      category = 'All roles';
      query = '';
      show('jobs');
      say('Job matches updated');
    } else if (form.id === 'newJob') {
      const id = db.jobs.length;
      db.jobs.push({
        ...values,
        id,
        level: levels.indexOf(values.level),
        salary: +values.salary,
      });
      employerJob = id;
      company = values.company;
      dialog.close();
      showJob(id);
      say(
        notices().some((n) => n.id === 'role' + id)
          ? 'Sample job added to Explore and Alerts'
          : 'Sample job added to Explore',
      );
    }
  });
  const linked = new URLSearchParams(location.search).get('job');
  if (linked !== null && /^\d+$/.test(linked) && db.jobs[+linked])
    showJob(+linked);
  else render(true);
})();

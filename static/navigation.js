const menu = document.getElementById('overlay');
const menuButton = document.getElementById('menuBtn');
const jobMenu = document.querySelector('.job-menu');
menuButton.addEventListener('click', () => {
  menu.showModal();
  menuButton.setAttribute('aria-expanded', 'true');
});
document.getElementById('closeMenu').addEventListener('click', () => menu.close());
menu.addEventListener('close', () => {
  menuButton.setAttribute('aria-expanded', 'false');
});
matchMedia('(min-width: 1060px)').addEventListener('change', event => {
  if (event.matches && menu.open) menu.close();
  if (!event.matches) jobMenu.open = false;
});

// Close before a same-page job link moves focus to the results.
menu.addEventListener('click', event => {
  if (event.target.closest('a')) menu.close();
  if (event.target === menu && event.clientX < menu.getBoundingClientRect().left) menu.close();
}, {capture: true});
document.addEventListener('click', event => {
  if (!jobMenu.contains(event.target) || event.target.closest('a')) jobMenu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && jobMenu.open) {
    jobMenu.open = false;
    jobMenu.querySelector('summary').focus();
  }
});
jobMenu.addEventListener('focusout', event => {
  if (event.relatedTarget && !jobMenu.contains(event.relatedTarget)) jobMenu.open = false;
});

async function refreshCommunityStats(container) {
  const url = container.dataset.communityStats;
  const options = {method: 'POST', credentials: 'same-origin', cache: 'no-store'};
  let response = await fetch(url, options);
  if (response.ok && response.headers.get('X-JK-Visit') === 'confirm') {
    response = await fetch(url, options);
  }
  if (!response.ok) throw Error();
  const counts = await response.json();
  const format = new Intl.NumberFormat(document.documentElement.lang);
  for (const field of container.querySelectorAll('[data-count]')) {
    const count = counts[field.dataset.count];
    if (!Number.isSafeInteger(count) || count < 0) throw Error();
    field.textContent = format.format(count);
  }
}

const communityStats = document.querySelector('[data-community-stats]');
if (communityStats) {
  refreshCommunityStats(communityStats).catch(() => {
    communityStats.querySelector('[data-count-note]').textContent = 'Community counts are temporarily unavailable.';
  });
}

// function showAppNotice() {
//   const notice = document.querySelector('.app-notice');
//   if (!notice || document.hidden) return;
//   document.removeEventListener('visibilitychange', showAppNotice);
//   const key = 'jkstream:app-notice:v1';
//   try {
//     if (sessionStorage.getItem(key)) return;
//     sessionStorage.setItem(key, 'shown');
//   } catch { /* Storage may be disabled. The timer still dismisses the notice. */ }

//   notice.hidden = false;
//   const dismiss = () => { notice.hidden = true; };
//   window.setTimeout(dismiss, 5000);
//   window.addEventListener('pagehide', dismiss, {once: true});
// }
document.addEventListener('DOMContentLoaded', () => {
  const notice = document.querySelector('.app-notice');

  if (!notice) return;

  notice.hidden = false;

  setTimeout(() => {
    notice.hidden = true;
  }, 5000);
});

if (document.hidden) document.addEventListener('visibilitychange', showAppNotice);
else showAppNotice();

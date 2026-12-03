const menu = document.getElementById('overlay');
const menuButton = document.getElementById('menuBtn');
menuButton.addEventListener('click', () => {
  menu.showModal();
  menuButton.setAttribute('aria-expanded', 'true');
});
document.getElementById('closeMenu').addEventListener('click', () => menu.close());
menu.addEventListener('close', () => {
  menuButton.setAttribute('aria-expanded', 'false');
  if (menuButton.offsetWidth) menuButton.focus();
});
matchMedia('(min-width: 993px)').addEventListener('change', event => {
  if (event.matches && menu.open) menu.close();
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

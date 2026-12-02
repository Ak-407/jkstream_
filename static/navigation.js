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

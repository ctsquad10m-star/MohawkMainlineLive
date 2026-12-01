(() => {
  'use strict';
  const pages = ['scanner', 'cameras', 'map', 'trains', 'settings'];
  function showPage() {
    const page = location.hash.slice(1).toLowerCase();
    const selected = pages.includes(page) ? page : 'map';
    pages.forEach(name => {
      document.getElementById(`panel-${name}`).hidden = name !== selected;
      const link = document.querySelector(`[data-page="${name}"]`);
      if (name === selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }
  addEventListener('hashchange', showPage);
  showPage();
})();

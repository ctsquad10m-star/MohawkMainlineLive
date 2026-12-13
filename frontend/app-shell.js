(() => {
  'use strict';
  const pages = ['scanner', 'cameras', 'map', 'trains', 'train-log', 'settings'];
  const scannerShortcut = document.getElementById('scannerShortcut');
  function showPage() {
    const page = location.hash.slice(1).toLowerCase();
    const selected = pages.includes(page) ? page : 'map';
    scannerShortcut.hidden = true;
    pages.forEach(name => {
      document.getElementById(`panel-${name}`).hidden = name !== selected;
      const link = document.querySelector(`[data-page="${name}"]`);
      if (name === selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.dispatchEvent(new CustomEvent('app-page-change', { detail: selected }));
  }
  addEventListener('hashchange', showPage);
  showPage();
})();

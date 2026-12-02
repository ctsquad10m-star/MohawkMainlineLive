(() => {
  'use strict';
  const pages = ['scanner', 'cameras', 'map', 'trains', 'settings'];
  const scannerFrame = document.getElementById('scannerFrame');
  const scannerShortcut = document.getElementById('scannerShortcut');
  let scannerOpened = false;
  function showPage() {
    const page = location.hash.slice(1).toLowerCase();
    const selected = pages.includes(page) ? page : 'map';
    if (selected === 'scanner' && !scannerOpened) {
      scannerFrame.src = scannerFrame.dataset.src;
      scannerOpened = true;
    }
    scannerShortcut.hidden = !scannerOpened || selected === 'scanner';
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

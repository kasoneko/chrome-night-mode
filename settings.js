(() => {
  'use strict';

  const globalKey = 'globalEnabled';

  const siteKey = (host) => `site:${host}`;

  function hostFor(address) {
    if (!address) return '';

    let url;
    try {
      url = new URL(address);
    } catch {
      return '';
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (url.hostname === 'chromewebstore.google.com') return '';
    if (url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore')) return '';
    return url.hostname;
  }

  function read(host) {
    const key = siteKey(host);
    return chrome.storage.local.get(host ? [globalKey, key] : [globalKey]).then((values) => ({
      globalEnabled: values[globalKey] !== false,
      siteEnabled: values[key] !== false
    }));
  }

  function relevant(changes, area, host) {
    return area === 'local' && (globalKey in changes || (host && siteKey(host) in changes));
  }

  function writeSite(host, enabled) {
    const key = siteKey(host);
    return enabled ? chrome.storage.local.remove(key) : chrome.storage.local.set({ [key]: false });
  }

  globalThis.NightSettings = Object.freeze({ globalKey, hostFor, read, relevant, writeSite });
})();

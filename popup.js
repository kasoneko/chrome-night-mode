(() => {
  'use strict';

  const settings = globalThis.NightSettings;
  const globalSwitch = document.querySelector('#global-toggle');
  const siteSwitch = document.querySelector('#site-toggle');
  const hostname = document.querySelector('#hostname');
  const status = document.querySelector('#status');

  let tabId;
  let host = '';
  let policy;
  let busy = false;
  let issue = '';
  let phase = 'pending';
  let statusRun = 0;
  let readRun = 0;

  function display(text, tone = 'muted') {
    status.textContent = text;
    status.dataset.tone = tone;
  }

  function render() {
    globalSwitch.disabled = busy || !policy;
    siteSwitch.disabled = busy || !host || !policy?.globalEnabled;
    globalSwitch.checked = Boolean(policy?.globalEnabled);
    siteSwitch.checked = Boolean(host && policy?.siteEnabled && policy.globalEnabled);
    hostname.textContent = host;
    hostname.title = host;

    if (issue) display(issue, 'error');
    else if (!policy) display('正在读取设置…');
    else if (!policy.globalEnabled) display('已在所有网站关闭');
    else if (!host) display('此页面无法应用夜间模式');
    else if (!policy.siteEnabled) display('已在当前网站关闭');
    else if (phase === 'dark') display('夜间模式已生效', 'active');
    else if (phase === 'native') display('当前网站已使用深色配色', 'active');
    else if (phase === 'system') display('当前使用系统高对比度配色');
    else if (phase === 'reload') display('刷新普通网页后即可生效');
    else display('正在识别网页配色…');
  }

  function ping() {
    return chrome.tabs.sendMessage(tabId, { type: 'nightModeStatus' }, { frameId: 0 });
  }

  async function updateStatus(tries = 0, allowInjection = true) {
    const run = ++statusRun;
    if (!host || !policy?.globalEnabled || !policy.siteEnabled) return;

    let response;
    try {
      response = await ping();
    } catch {
      // Static scripts start on navigation. Apply to the active pre-existing tab when allowed.
      if (allowInjection && !tries && run === statusRun) {
        try {
          await chrome.scripting.executeScript({ target: { tabId }, files: ['settings.js', 'palette.js', 'content.js'] });
          response = await ping();
        } catch {
          // Chrome also blocks scripting on reserved pages and when site access is withheld.
        }
      }
    }

    if (run !== statusRun) return;
    phase = response?.phase ?? 'reload';
    if (phase === 'off' || phase === 'unavailable') phase = 'pending';
    render();
    if (phase === 'pending') {
      if (tries < 12) {
        setTimeout(() => { if (run === statusRun) updateStatus(tries + 1, false); }, 200);
      } else {
        phase = 'reload';
        render();
      }
    }
  }

  async function readPolicy() {
    const run = ++readRun;
    try {
      const current = await settings.read(host);
      if (run !== readRun) return;
      policy = current;
      phase = 'pending';
      render();
      updateStatus();
    } catch {
      if (run !== readRun) return;
      issue = '读取设置失败，请重新打开菜单';
      render();
    }
  }

  async function change(write) {
    if (busy) return;
    busy = true;
    issue = '';
    try {
      await write();
      await readPolicy();
    } catch {
      issue = '设置未保存，请再试一次';
    } finally {
      busy = false;
      render();
    }
  }

  globalSwitch.addEventListener('change', () => {
    const enabled = globalSwitch.checked;
    change(() => chrome.storage.local.set({ [settings.globalKey]: enabled }));
  });

  siteSwitch.addEventListener('change', () => {
    const enabled = siteSwitch.checked;
    change(() => settings.writeSite(host, enabled));
  });

  async function start() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tabId = tab?.id;
      host = settings.hostFor(tab?.url);
      if (!tab?.url && Number.isInteger(tabId)) {
        try {
          host = (await ping())?.host ?? '';
        } catch {
          host = '';
        }
      }
    } catch {
      host = '';
    }

    chrome.storage.onChanged.addListener((changes, area) => {
      if (!busy && settings.relevant(changes, area, host)) readPolicy();
    });
    readPolicy();
  }

  start();
})();

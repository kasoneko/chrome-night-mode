(() => {
  'use strict';

  if (globalThis.nightModeLoaded) return;
  if (document.contentType !== 'text/html' && document.contentType !== 'application/xhtml+xml') return;

  const settings = globalThis.NightSettings;
  const paint = globalThis.NightPalette;
  const host = settings.hostFor(location.href);
  const ancestors = location.ancestorOrigins;
  if (!host || (self !== top && settings.hostFor(ancestors[ancestors.length - 1]) !== host)) return;
  globalThis.nightModeLoaded = true;

  const marker = 'data-night-mode-palette';
  const specificity = ':not(#night-mode-css#night-mode-css#night-mode-css)';
  const untouched = new Set(['head', 'script', 'style', 'link', 'meta', 'template', 'iframe', 'img', 'picture',
    'video', 'audio', 'canvas', 'object', 'embed']);
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const controls = 'a, button, input, textarea, select, label, summary, [role=button], [role=tab], [tabindex]';
  const themeAttributes = ['data-theme', 'data-color-mode', 'data-color-scheme', 'data-bs-theme', 'data-appearance'];
  const watchedAttributes = ['class', 'style', 'hidden', 'open', 'checked', 'disabled', 'type', 'href', 'rel',
    'bgcolor', 'color', 'fill', 'stroke', 'aria-selected', 'aria-expanded', 'data-state', ...themeAttributes];
  const sides = ['Top', 'Right', 'Bottom', 'Left'];

  function pageStyles() {
    const base = `:root${specificity} { color-scheme: dark !important; }`;
    if (host !== 'bilibili.com' && !host.endsWith('.bilibili.com')) return base;

    // The comment components read inherited color tokens inside their shadow roots.
    return `${base}
      :is(#commentapp, bili-comments)${specificity} {
        --text1: #e7e9ee !important;
        --text2: #c0c5cf !important;
        --text3: #a3aab7 !important;
        --text4: #8c95a4 !important;
        --text_link: #65c6f3 !important;
        --bg1: ${paint.css(paint.canvasColor)} !important;
        --bg1_rgb: ${paint.canvasColor.slice(0, 3).join(', ')} !important;
        --bg1_float: #1b1d23 !important;
        --bg2: #191b20 !important;
        --bg2_float: #242730 !important;
        --bg3: #20232a !important;
        --graph_bg_thin: #191b20 !important;
        --graph_bg_regular: #242730 !important;
        --graph_bg_regular_float: #292c35 !important;
        --graph_bg_thick: #30343d !important;
        --graph_weak: #3c424d !important;
        --line_light: #2a2e36 !important;
        --line_regular: #393f49 !important;
        --brand_blue_thin: #153142 !important;
        --brand_pink_thin: #3a2632 !important;
      }`;
  }

  function sourceStyle(element, pseudo = null) {
    const style = getComputedStyle(element, pseudo);
    if (style.transitionDuration === '0s') return style;

    // When the palette is hidden for a read, a CSS transition can still mask the site's target color.
    const destinations = new Map();
    for (const animation of element.getAnimations()) {
      const property = animation.transitionProperty;
      if (!property || !/(?:color|^fill$|^stroke$)/.test(property)) continue;
      if ((animation.effect?.pseudoElement ?? null) !== pseudo) continue;
      const name = property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()).replace(/^Webkit/, 'webkit');
      const end = animation.effect.getKeyframes().at(-1);
      const value = end?.[name] ?? end?.[property];
      if (typeof value === 'string') destinations.set(name, value);
    }

    if (destinations.size === 0) return style;
    return new Proxy(style, { get: (target, name) => destinations.get(name) ?? target[name] });
  }

  function alreadyDark(prefersDark) {
    const html = sourceStyle(document.documentElement);
    const body = sourceStyle(document.body);
    const explicit = paint.over(paint.parse(body.backgroundColor), paint.parse(html.backgroundColor));
    if (explicit[3] > 0.95 && paint.luminance(explicit) > 0.24) return false;

    const schemes = html.colorScheme.split(' ');
    const darkCanvas = schemes.includes('dark') && (prefersDark || !schemes.includes('light') || schemes[0] === 'dark');
    const fallback = darkCanvas ? paint.canvasColor : [255, 255, 255, 1];
    const samples = [[0.50, 0.50], [0.24, 0.25], [0.76, 0.27], [0.24, 0.73], [0.76, 0.75]];
    let darkPoints = 0;

    for (const [x, y] of samples) {
      const element = document.elementFromPoint(x * innerWidth, y * innerHeight) ?? document.body;
      let surface = paint.transparent;
      for (let node = element; node && surface[3] < 0.98; node = node.parentElement) {
        surface = paint.over(surface, paint.parse(getComputedStyle(node).backgroundColor));
      }
      surface = paint.over(surface, fallback);
      const ink = paint.parse(getComputedStyle(element).color);
      if (paint.luminance(surface) < 0.13 && paint.contrast(ink, surface) >= 3.3) darkPoints += 1;
    }

    return darkPoints >= 4;
  }

  function backdrop(style, parent, root = false, fixedFill = false) {
    const image = paint.backgroundImage(style.backgroundImage);
    const original = paint.parse(style.backgroundColor);
    let fill = image.photo || fixedFill ? original : paint.surface(original);
    if (root && !image.photo && !fixedFill) fill = paint.over(fill, paint.canvasColor);

    const shaded = paint.over(fill, parent.surface);
    return {
      fill,
      gradient: image.source,
      surface: image.brightest ? paint.over(image.brightest, shaded) : shaded,
      photo: image.photo || (parent.photo && fill[3] < 0.72 && (image.brightest?.[3] ?? 0) < 0.85)
    };
  }

  function contextFor(element, cache) {
    const missing = [];
    let node = element;
    while (node && !cache.has(node)) {
      missing.push(node);
      node = node.parentElement;
    }

    let parent = node ? cache.get(node) : { surface: paint.canvasColor, photo: false, icon: false };
    while (missing.length) {
      const child = missing.pop();
      const style = sourceStyle(child);
      const root = child === document.documentElement;
      const fixedFill = child.hasAttribute('style') && child.style?.getPropertyPriority('background-color') === 'important';
      const colors = backdrop(style, parent, root, fixedFill);
      let icon = parent.icon;
      if (child.localName === 'svg') {
        const width = parseFloat(style.width);
        const height = parseFloat(style.height);
        icon = width > 0 && width <= 40 && height > 0 && height <= 40;
      }
      const ink = colors.photo ? style.color : paint.css(paint.readable(paint.parse(style.color), colors.surface));
      const context = { ...colors, icon, style, ink };
      cache.set(child, context);
      parent = context;
    }
    return parent;
  }

  function declarations(style, context, ink) {
    const result = [];
    if (ink) result.push(['color', ink]);
    if (context.fill[3]) result.push(['background-color', paint.css(context.fill)]);
    if (context.gradient) result.push(['background-image', context.gradient]);

    if (style.webkitTextFillColor !== style.color) {
      const fill = paint.parse(style.webkitTextFillColor);
      if (fill[3] && !context.photo) {
        result.push(['-webkit-text-fill-color', paint.css(paint.readable(fill, context.surface))]);
      }
    }

    if (!context.photo) {
      for (const side of sides) {
        if (parseFloat(style[`border${side}Width`]) > 0) {
          const color = paint.parse(style[`border${side}Color`]);
          if (color[3]) result.push([`border-${side.toLowerCase()}-color`, paint.css(paint.border(color, context.surface))]);
        }
      }

      if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) {
        const color = paint.parse(style.outlineColor);
        if (color[3]) result.push(['outline-color', paint.css(paint.readable(color, context.surface, 3.1))]);
      }
    }

    return result;
  }

  function styleEffects(element, context) {
    const { style, ink } = context;
    if (element.namespaceURI === svgNamespace) {
      if (!context.icon || context.photo) return [];
      const result = [['color', ink]];
      for (const property of ['fill', 'stroke']) {
        const color = paint.parse(style[property]);
        if (color[3] && paint.chroma(color) < 28 && paint.contrast(color, context.surface) < 3.1) {
          result.push([property, paint.css(paint.readable(color, context.surface))]);
        }
      }
      return [['', result]];
    }

    const result = [['', declarations(style, context, ink)]];
    for (const pseudo of ['::before', '::after']) {
      const generated = sourceStyle(element, pseudo);
      if (generated.content === 'none' || generated.content === 'normal') continue;
      const colors = backdrop(generated, context);
      const text = colors.photo ? generated.color : paint.css(paint.readable(paint.parse(generated.color), colors.surface));
      result.push([pseudo, declarations(generated, colors, text)]);
    }

    if ((element.localName === 'input' || element.localName === 'textarea') && element.hasAttribute('placeholder')) {
      const placeholder = sourceStyle(element, '::placeholder');
      const color = paint.readable(paint.parse(placeholder.color), context.surface);
      result.push(['::placeholder', [['color', paint.css(color)]]]);
    }

    return result;
  }

  class PageTheme {
    constructor() {
      this.phase = 'pending';
      this.sheet = new CSSStyleSheet();
      this.sheet.replaceSync(pageStyles());
      this.sheet.disabled = true;
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.sheet];
      this.rules = new Map();
      this.roots = new Set();
      this.singles = new Set();
      this.branches = [];
      this.scanningPage = false;
      this.scanAgain = false;
      this.frame = 0;
      this.refreshTimer = 0;
      this.checkNative = false;
      this.viewportNeeded = true;
      this.life = new AbortController();
      this.prefersDark = matchMedia('(prefers-color-scheme: dark)');
      this.forcedColors = matchMedia('(forced-colors: active)');
      this.observer = new MutationObserver((records) => this.mutated(records));

      const options = { signal: this.life.signal };
      const refresh = () => this.refreshSoon();
      this.prefersDark.addEventListener('change', refresh, options);
      this.forcedColors.addEventListener('change', refresh, options);
      addEventListener('resize', refresh, options);
      addEventListener('load', (event) => {
        if (event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) refresh();
      }, { ...options, capture: true });

      for (const event of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'focusin', 'focusout', 'change', 'toggle']) {
        document.addEventListener(event, (input) => this.interacted(input), { ...options, capture: true, passive: true });
      }

      if (document.body) this.wholePage();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
          this.viewportNeeded = true;
          this.wholePage();
        }, { ...options, once: true });
      }

      this.observer.observe(document, { attributes: true, attributeFilter: watchedAttributes, childList: true,
        characterData: true, subtree: true });
    }

    stop() {
      this.life.abort();
      this.observer.disconnect();
      cancelAnimationFrame(this.frame);
      clearTimeout(this.refreshTimer);
      this.sheet.disabled = true;
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== this.sheet);
      for (const element of document.querySelectorAll(`[${marker}]`)) element.removeAttribute(marker);
    }

    wholePage() {
      if (!document.body) return;
      this.checkNative = true;

      if (this.scanningPage) {
        // A stylesheet load can invalidate an in-flight scan. Let it reach the rest of the page first.
        this.scanAgain = true;
      } else {
        this.scanningPage = true;
        this.roots.clear();
        this.singles.clear();
        this.branches = [document.documentElement];
      }
      this.schedule();
    }

    refreshSoon() {
      if (this.refreshTimer) return;
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = 0;
        this.wholePage();
      }, 100);
    }

    schedule() {
      if (!this.frame && (this.checkNative || this.roots.size || this.singles.size || this.branches.length)) {
        this.frame = requestAnimationFrame(() => this.flush());
      }
    }

    prioritizeViewport() {
      const nodes = document.body.querySelectorAll('*');
      if (nodes.length < 250) return;
      this.singles.add(document.documentElement);
      this.singles.add(document.body);

      const limit = Math.min(nodes.length, 4000);
      for (let index = 0; index < limit && this.singles.size < 280; index += 1) {
        const element = nodes[index];
        if (untouched.has(element.localName) || element.namespaceURI === svgNamespace) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth) {
          this.singles.add(element);
        }
      }
    }

    mutated(records) {
      for (const record of records) {
        const target = record.target;
        if (target.parentElement?.localName === 'style' || target.localName === 'style' || target.localName === 'link') {
          this.refreshSoon();
          continue;
        }

        if (record.type === 'attributes' && target instanceof Element) {
          if (target === document.documentElement || target === document.body || themeAttributes.includes(record.attributeName)) {
            this.refreshSoon();
          } else if (this.phase === 'dark' && !untouched.has(target.localName)) {
            if (record.attributeName !== 'href' && record.attributeName !== 'rel') this.roots.add(target);
          }
          continue;
        }

        for (const node of record.addedNodes) {
          if (!(node instanceof Element) || !node.isConnected) continue;
          if (node.localName === 'style' || node.localName === 'link' || this.phase !== 'dark') {
            this.refreshSoon();
          } else if (!untouched.has(node.localName)) {
            this.roots.add(node);
          }
        }
      }
      this.schedule();
    }

    interacted(event) {
      if (this.phase !== 'dark' || !(event.target instanceof Element)) return;
      const target = event.target.closest(controls) ?? event.target;
      if (event.relatedTarget instanceof Element && target.contains(event.relatedTarget)) return;
      if (target === document.body || target === document.documentElement || untouched.has(target.localName)) return;

      if (event.type === 'toggle' || target.matches(controls)) this.roots.add(target);
      else this.singles.add(target);
      const row = target.closest('li, tr, details');
      if (row) this.roots.add(row);
      this.schedule();
    }

    nextElement() {
      while (this.singles.size || this.branches.length || this.roots.size) {
        if (this.singles.size) {
          const [element] = this.singles;
          this.singles.delete(element);
          if (element.isConnected) return { element, descend: false };
          continue;
        }

        let element = this.branches.pop();
        if (!element) {
          this.scanningPage = false;
          if (this.scanAgain) break;
          [element] = this.roots;
          this.roots.delete(element);
        }
        if (element?.isConnected && !untouched.has(element.localName)) return { element, descend: true };
      }
      if (!this.branches.length) this.scanningPage = false;
      return null;
    }

    flush() {
      this.frame = 0;
      if (!document.body) return;
      const cache = new WeakMap();
      const updates = [];
      const starting = this.phase !== 'dark';
      const timeBudget = starting || this.viewportNeeded || this.singles.size > 20 ? 20 : 12;
      this.sheet.disabled = true;
      try {
        if (this.checkNative) {
          this.checkNative = false;
          if (this.forcedColors.matches) this.phase = 'system';
          else this.phase = alreadyDark(this.prefersDark.matches) ? 'native' : 'dark';
        }

        if (this.phase !== 'dark') {
          this.roots.clear();
          this.singles.clear();
          this.branches = [];
          this.scanningPage = false;
          this.scanAgain = false;
          return;
        }

        if (starting || this.viewportNeeded) {
          this.viewportNeeded = false;
          this.prioritizeViewport();
        }
        const start = performance.now();
        // Read the site's original colors before writing any palette rules for this batch.
        for (let count = 0; count < 500 && (count % 12 || count === 0 || performance.now() - start < timeBudget); count += 1) {
          const entry = this.nextElement();
          if (!entry) break;
          const { element, descend } = entry;
          const context = contextFor(element, cache);
          if (context.style.display === 'none') continue;
          if (element.namespaceURI === svgNamespace && !context.icon) continue;

          updates.push([element, styleEffects(element, context)]);
          if (descend) {
            for (let child = element.lastElementChild; child; child = child.previousElementSibling) this.branches.push(child);
          }
        }

        for (const [element, effects] of updates) this.apply(element, effects);
      } finally {
        this.sheet.disabled = this.phase !== 'dark';
      }
      if (!this.branches.length) this.scanningPage = false;
      if (this.scanAgain && !this.scanningPage) {
        this.scanAgain = false;
        this.wholePage();
      } else {
        this.schedule();
      }
    }

    apply(element, effects) {
      if (!effects.length) {
        if (element.hasAttribute(marker)) element.removeAttribute(marker);
        return;
      }

      const signature = JSON.stringify(effects);
      let id = this.rules.get(signature);
      if (!id) {
        id = String(this.rules.size + 1);
        const selector = `[${marker}="${id}"]${specificity}`;
        for (const [pseudo, properties] of effects) {
          const declarations = properties.map(([name, value]) => `${name}: ${value} !important;`).join(' ');
          this.sheet.insertRule(`${selector}${pseudo} { ${declarations} }`, this.sheet.cssRules.length);
        }
        this.rules.set(signature, id);
      }
      if (element.getAttribute(marker) !== id) element.setAttribute(marker, id);
    }
  }

  let theme;
  let phase = 'pending';
  let revision = 0;

  async function updatePolicy() {
    const request = ++revision;
    try {
      const policy = await settings.read(host);
      if (request !== revision) return;

      if (policy.globalEnabled && policy.siteEnabled) {
        theme ??= new PageTheme();
      } else {
        theme?.stop();
        theme = null;
        phase = 'off';
      }
    } catch {
      if (request !== revision) return;
      theme?.stop();
      theme = null;
      phase = 'unavailable';
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (settings.relevant(changes, area, host)) updatePolicy();
  });
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type === 'nightModeStatus') reply({ host, phase: theme?.phase ?? phase });
  });
  addEventListener('pageshow', (event) => {
    if (event.persisted) updatePolicy();
  });
  updatePolicy();
})();

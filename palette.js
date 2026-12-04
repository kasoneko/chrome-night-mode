(() => {
  'use strict';

  const canvasColor = [16, 17, 19, 1];
  const transparent = [0, 0, 0, 0];
  const white = [250, 251, 253, 1];
  const black = [13, 14, 17, 1];
  const colorCache = new Map();
  const linear = Array.from({ length: 256 }, (_, value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  let colorReader;

  function parse(value) {
    if (!value || value === 'none' || value === 'transparent') return transparent;
    if (colorCache.has(value)) return colorCache.get(value);

    const rgb = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(value);
    let paint;
    if (rgb) {
      paint = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), Number(rgb[4] ?? 1)];
    } else if (CSS.supports('color', value)) {
      // Computed styles can retain CSS Color 4 syntax such as oklch() and color(display-p3 ...).
      if (!colorReader) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        colorReader = canvas.getContext('2d', { willReadFrequently: true });
      }
      colorReader.clearRect(0, 0, 1, 1);
      colorReader.fillStyle = value;
      colorReader.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = colorReader.getImageData(0, 0, 1, 1).data;
      paint = [r, g, b, a / 255];
    } else {
      return transparent;
    }

    if (colorCache.size >= 2048) colorCache.clear();
    colorCache.set(value, paint);
    return paint;
  }

  const channel = (value) => Math.round(Math.min(255, Math.max(0, value)));

  function css(color) {
    const [r, g, b, a] = color;
    return `rgba(${channel(r)}, ${channel(g)}, ${channel(b)}, ${Number(a.toFixed(3))})`;
  }

  function over(foreground, backdrop) {
    const front = foreground[3];
    if (front === 0) return backdrop;
    if (front === 1 || backdrop[3] === 0) return foreground;
    const back = backdrop[3] * (1 - front);
    const alpha = front + back;
    return [
      (foreground[0] * front + backdrop[0] * back) / alpha,
      (foreground[1] * front + backdrop[1] * back) / alpha,
      (foreground[2] * front + backdrop[2] * back) / alpha,
      alpha
    ];
  }

  function luminance([r, g, b]) {
    return 0.2126 * linear[channel(r)] + 0.7152 * linear[channel(g)] + 0.0722 * linear[channel(b)];
  }

  function contrast(paint, backdrop) {
    const first = luminance(over(paint, backdrop)) + 0.05;
    const second = luminance(backdrop) + 0.05;
    return Math.max(first, second) / Math.min(first, second);
  }

  const brightness = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const chroma = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);

  function mix([r1, g1, b1, a1], [r2, g2, b2, a2], amount) {
    return [r1 + (r2 - r1) * amount, g1 + (g2 - g1) * amount, b1 + (b2 - b1) * amount, a1 + (a2 - a1) * amount];
  }

  function surface(paint) {
    const level = brightness(paint);
    if (!paint[3] || level <= 48) return paint;

    if (chroma(paint) >= 55 && level < 210) {
      // Preserve the hue of controls and status colors while making room for light text.
      let shade = paint;
      const floor = [0, 0, 0, paint[3]];
      while (luminance(shade) > 0.17) shade = mix(shade, floor, 0.09);
      return shade;
    }

    const tone = 16 + (255 - level) * 0.19;
    return [tone + (paint[0] - level) * 0.24, tone + 1 + (paint[1] - level) * 0.24,
      tone + 3 + (paint[2] - level) * 0.24, paint[3]];
  }

  function readable(paint, backdrop, minimum = 4.6) {
    if (!paint[3] || contrast(paint, backdrop) >= minimum) return paint;

    const endpoint = contrast(white, backdrop) >= contrast(black, backdrop) ? white : black;
    if (endpoint === white && chroma(paint) < 28 && minimum > 4) {
      const tone = Math.max(179, 235 - brightness(paint) * 0.31);
      const light = [tone, tone + 2, tone + 5, Math.max(0.82, paint[3])];
      if (contrast(light, backdrop) >= minimum) return light;
    }

    let lightEnough = 1;
    let insufficient = 0;
    for (let step = 0; step < 8; step += 1) {
      const middle = (lightEnough + insufficient) / 2;
      if (contrast(mix(paint, endpoint, middle), backdrop) >= minimum) lightEnough = middle;
      else insufficient = middle;
    }
    return mix(paint, endpoint, lightEnough);
  }

  function border(paint, backdrop) {
    if (!paint[3]) return paint;
    if (chroma(paint) >= 35) return readable(paint, backdrop, 1.65);
    const line = brightness(paint) > 96 ? [58, 62, 70, paint[3]] : [70, 75, 84, paint[3]];
    return readable(line, backdrop, 1.65);
  }

  function backgroundImage(value) {
    const photo = /\b(?:url|(?:-webkit-)?image-set|cross-fade|paint|element|image)\(/i.test(value);
    if (photo || !value.includes('gradient(')) return { photo };

    let brightest = transparent;
    const source = value.replace(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]+\)|\btransparent\b/gi, (token) => {
      const paint = parse(token);
      if (!paint[3]) return token;
      const dark = surface(paint);
      if (luminance(over(dark, canvasColor)) > luminance(over(brightest, canvasColor))) brightest = dark;
      return css(dark);
    });
    return { photo, source, brightest };
  }

  globalThis.NightPalette = Object.freeze({ canvasColor, transparent, parse, css, over, luminance, contrast,
    chroma, surface, readable, border, backgroundImage });
})();

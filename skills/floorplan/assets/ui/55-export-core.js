// Small, DOM-free calculations shared by the viewer's static export actions and tests.
(() => {
  const SHARE_WIDTH = 1200, SHARE_HEIGHT = 630;
  const RASTER_SCALE = 2, MAX_RASTER_EDGE = 8192, MAX_RASTER_PIXELS = 16 * 1024 * 1024;
  const SHARE_FRAME = Object.freeze({
    width: SHARE_WIDTH,
    height: SHARE_HEIGHT,
    padding: 36,
    titleY: 72,
    summaryY: 98,
    diagram: Object.freeze({ x: 36, y: 120, width: 1128, height: 438, inset: 18 }),
    footerY: 594,
  });

  function rasterSize(width, height, requestedScale = RASTER_SCALE) {
    if (![width, height, requestedScale].every(Number.isFinite) || width <= 0 || height <= 0 || requestedScale <= 0) {
      throw new RangeError('The map has invalid SVG dimensions.');
    }
    const scale = Math.min(
      requestedScale,
      MAX_RASTER_EDGE / Math.max(width, height),
      Math.sqrt(MAX_RASTER_PIXELS / (width * height)),
    );
    if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('The map is too large to rasterize.');
    return {
      width: Math.max(1, Math.floor(width * scale)),
      height: Math.max(1, Math.floor(height * scale)),
      scale,
    };
  }

  function fitDiagram(width, height, frame = SHARE_FRAME.diagram) {
    if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      throw new RangeError('The map has invalid SVG dimensions.');
    }
    const availableWidth = frame.width - frame.inset * 2;
    const availableHeight = frame.height - frame.inset * 2;
    const scale = Math.min(availableWidth / width, availableHeight / height);
    const drawWidth = width * scale, drawHeight = height * scale;
    return {
      x: frame.x + frame.inset + (availableWidth - drawWidth) / 2,
      y: frame.y + frame.inset + (availableHeight - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
      scale,
    };
  }

  function variableText(variables) {
    return Object.keys(variables).sort()
      .filter((name) => name.startsWith('--') && variables[name] !== '')
      .map((name) => `${name}: ${variables[name]};`)
      .join(' ');
  }

  function themeCss(theme, darkVariables, lightVariables) {
    const dark = variableText(darkVariables), light = variableText(lightVariables);
    if (theme === 'auto') {
      return `:root, svg { ${dark} }\n` +
        `@media (prefers-color-scheme: light) { :root, svg { ${light} } }\n` +
        `svg[data-theme="dark"] { ${dark} }\nsvg[data-theme="light"] { ${light} }\n`;
    }
    if (theme !== 'light' && theme !== 'dark') throw new TypeError('Choose Auto, Light, or Dark for SVG export.');
    const selected = theme === 'light' ? light : dark;
    return `:root, svg { ${selected} }\nsvg[data-theme="${theme}"] { ${selected} }\n`;
  }

  window.FloorplanExportCore = Object.freeze({
    RASTER_SCALE,
    SHARE_FRAME,
    rasterSize,
    fitDiagram,
    themeCss,
  });
})();
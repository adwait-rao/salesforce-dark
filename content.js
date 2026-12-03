/* Salesforce Dark Theme (inversion edition)
 *
 * How it works
 *  1. The top-level page gets an SVG colour-matrix filter that flips brightness but keeps hue and
 *     saturation (so blues stay blue, reds stay red). Because the filter is applied to the final
 *     rendered page, everything darkens: Lightning, shadow DOM, Classic, Visualforce iframes, native
 *     scrollbars and form controls. No Salesforce CSS variables are touched.
 *  2. Pictures and coloured icons get the exact inverse filter so they keep their real colours.
 *  3. Accent colour: brand elements get a colour that is pre-inverted, so that after the page filter
 *     it shows up as exactly the accent you picked.
 */
(() => {
  const DEFAULTS = { enabled: true, accent: "#4da3ff", surface: "balanced" };
  // a: higher = darker page. White ends up at (1 - a) grey.
  const DEPTH = { soft: 0.86, balanced: 0.9, deep: 0.94 };
  const LEGACY = { midnight: "deep", charcoal: "balanced", slate: "soft" };

  // Anything matching these keeps its natural colours. Add your own selectors if something looks wrong.
  const KEEP_NATURAL = [
    "img", "picture", "video", "canvas",
    '[style*="url("]',
    '[class*="slds-icon-standard-"]', '[class*="slds-icon-custom-"]',
    '[class*="slds-icon-action-"]', '[class*="slds-icon-doctype-"]',
    'lightning-icon[icon-name^="standard:"]', 'lightning-icon[icon-name^="custom:"]',
    'lightning-icon[icon-name^="action:"]', 'lightning-icon[icon-name^="doctype:"]',
    "lightning-avatar"
  ];

  const root = document.documentElement;
  root.setAttribute("data-sfdt", "");
  const isFrame = (() => { try { return window !== window.top; } catch (e) { return true; } })();
  if (isFrame) root.setAttribute("data-sfdt-frame", "");

  // ---------- colour maths ----------
  const clamp = (n, a = 0, b = 255) => Math.min(b, Math.max(a, n));
  const c01 = (n) => Math.min(1, Math.max(0, n));
  const hexToRgb = (hex) => {
    let h = String(hex).replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgbToHex = (rgb) => "#" + rgb.map((v) => clamp(Math.round(v)).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => v + (B[i] - v) * t)); };
  const luminance = (hex) => {
    const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const ensureContrast = (fg, bg, min) => { let c = fg, t = 0; while (contrast(c, bg) < min && t < 1) { t += 0.05; c = mix(fg, "#ffffff", t); } return c; };

  // Brightness flip that preserves chroma:  x' = x - 2a*Y(x) + a   (Y = luma).  Luma becomes 1-(2a-1)Y.
  // Exact inverse:                           x  = x' - m*Y(x') + a/(2a-1),  m = 2a/(2a-1).
  const WT = [0.299, 0.587, 0.114];
  const luma = (v) => v[0] * WT[0] + v[1] * WT[1] + v[2] * WT[2];
  // desired on-screen colour -> source colour that the page filter will turn into it.
  // Exact for most colours; very bright saturated ones (e.g. yellow) are outside what a brightness
  // flip can reach, so we take the closest reachable colour (projected gradient descent, tiny cost).
  const flip = (S, a) => { const Y = luma(S); return S.map((v) => v - 2 * a * Y + a); };
  const toSrc = (hex, a) => {
    const D = hexToRgb(hex).map((v) => v / 255), Y = luma(D), m = 2 * a / (2 * a - 1);
    let S = D.map((v) => c01(v - m * Y + a / (2 * a - 1)));
    for (let i = 0; i < 300; i++) {
      const e = flip(S, a).map((v, k) => c01(v) - D[k]);
      const se = e[0] + e[1] + e[2];
      S = S.map((v, k) => c01(v - 0.15 * (e[k] - 2 * a * WT[k] * se)));
    }
    return rgbToHex(S.map((v) => v * 255));
  };
  // source colour -> what is actually shown (used for contrast checks after gamut clipping)
  const toDisp = (hex, a) => {
    const S = hexToRgb(hex).map((v) => v / 255), Y = luma(S);
    return rgbToHex(S.map((v) => c01(v - 2 * a * Y + a) * 255));
  };
  const matrix = (m, off) => [0, 1, 2].map((r) =>
    [0, 1, 2].map((c) => ((r === c ? 1 : 0) - m * WT[c]).toFixed(4)).concat(["0", off.toFixed(4)]).join(" ")
  ).concat("0 0 0 1 0").join(" ");

  const NS = "http://www.w3.org/2000/svg";
  let svgEl = null;
  function ensureFilters(a) {
    if (!svgEl || !svgEl.isConnected) {
      svgEl = document.createElementNS(NS, "svg");
      svgEl.setAttribute("width", "0"); svgEl.setAttribute("height", "0");
      svgEl.setAttribute("aria-hidden", "true");
      svgEl.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
      const defs = document.createElementNS(NS, "defs");
      ["sfdt-page", "sfdt-keep"].forEach((id) => {
        const f = document.createElementNS(NS, "filter");
        f.setAttribute("id", id);
        f.setAttribute("color-interpolation-filters", "sRGB");
        f.setAttribute("x", "0"); f.setAttribute("y", "0"); f.setAttribute("width", "100%"); f.setAttribute("height", "100%");
        const cm = document.createElementNS(NS, "feColorMatrix");
        cm.setAttribute("type", "matrix");
        f.appendChild(cm); defs.appendChild(f);
      });
      svgEl.appendChild(defs);
      root.appendChild(svgEl);
    }
    const [page, keep] = svgEl.querySelectorAll("feColorMatrix");
    page.setAttribute("values", matrix(2 * a, a));
    keep.setAttribute("values", matrix(2 * a / (2 * a - 1), a / (2 * a - 1)));
  }

  // ---------- CSS ----------
  const P = "html[data-sfdt]";
  function buildCss(cfg) {
    const surface = DEPTH[cfg.surface] ? cfg.surface : (LEGACY[cfg.surface] || "balanced");
    const a = DEPTH[surface];
    ensureFilters(a);
    const accent = /^#[0-9a-f]{6}$/i.test(cfg.accent) ? cfg.accent : DEFAULTS.accent;

    // on-screen palette
    const bgShown = rgbToHex([0, 0, 0].map(() => (1 - a) * 255 + 12));
    const text = ensureContrast(accent, bgShown, 4.8);
    const textHover = mix(text, "#ffffff", 0.2);
    const ui = ensureContrast(accent, bgShown, 3);
    const hover = luminance(accent) > 0.35 ? mix(accent, "#000000", 0.14) : mix(accent, "#ffffff", 0.14);
    const baseSrc = toSrc(accent, a);
    const onShown = contrast(toDisp(baseSrc, a), "#0b0d12") >= contrast(toDisp(baseSrc, a), "#ffffff") ? "#0b0d12" : "#ffffff";
    const S = {
      base: baseSrc, hover: toSrc(hover, a), text: toSrc(text, a),
      textHover: toSrc(textHover, a), ui: toSrc(ui, a), on: toSrc(onShown, a)
    };

    const keep = KEEP_NATURAL.join(", ");
    const kept = `${P} :is(${keep})`;
    const media = "img, picture, video, canvas";

    return `
/* ===== 1. page inversion (top frame only; iframes are inside it) ===== */
${P}:not([data-sfdt-frame]) { background-color: #fff; filter: url(#sfdt-page) !important; }

/* ===== 2. keep pictures and coloured icons natural (exact inverse of the page filter, via #sfdt-keep) ===== */
${kept} { filter: url(#sfdt-keep) !important; }
${kept} :is(${media}), ${kept} ${kept} { filter: none !important; }

/* ===== 3. accent (colours below are pre-inverted) ===== */
${P} .slds-button_brand, ${P} .slds-button--brand, ${P} .btnImportant, ${P} input.btnImportant {
  background-color: ${S.base} !important; border-color: ${S.base} !important; color: ${S.on} !important; }
${P} .slds-button_brand:hover, ${P} .slds-button--brand:hover, ${P} .btnImportant:hover {
  background-color: ${S.hover} !important; border-color: ${S.hover} !important; }
${P} .slds-button_outline-brand { border-color: ${S.ui} !important; color: ${S.text} !important; }
${P} .slds-button_neutral, ${P} .slds-button--neutral { color: ${S.text} !important; }
${P} .slds-button_neutral:hover, ${P} .slds-button--neutral:hover { color: ${S.textHover} !important; }

${P} a.slds-text-link, ${P} .slds-text-link, ${P} .outputLookupLink, ${P} .forceOutputLookup,
${P} a.slds-card__header-link, ${P} .slds-breadcrumb__item a, ${P} a[data-recordid],
${P} .bodyDiv a:not(.btn):not(.slds-button):link, ${P} .bodyDiv a:not(.btn):not(.slds-button):visited,
${P} .bPageBlock a:not(.btn):link, ${P} .bPageBlock a:not(.btn):visited,
${P} .setupcontent a:not(.btn):link, ${P} .setupcontent a:not(.btn):visited,
${P} .pageDescription a:link, ${P} .pageDescription a:visited, ${P} .helpLink, ${P} .helpButton a { color: ${S.text} !important; }
${P} a.slds-text-link:hover, ${P} .slds-text-link:hover, ${P} .outputLookupLink:hover,
${P} a.slds-card__header-link:hover, ${P} .slds-breadcrumb__item a:hover,
${P} .bodyDiv a:not(.btn):not(.slds-button):hover, ${P} .bPageBlock a:not(.btn):hover,
${P} .setupcontent a:not(.btn):hover, ${P} .helpLink:hover { color: ${S.textHover} !important; }

${P} .slds-context-bar { border-top-color: ${S.base} !important; }
${P} .slds-context-bar__item.slds-is-active::after { background-color: ${S.base} !important; }
${P} .slds-tabs_default__item.slds-is-active::after { background-color: ${S.base} !important; }
${P} .slds-tabs_default__item.slds-is-active .slds-tabs_default__link { border-bottom-color: ${S.base} !important; }
${P} .slds-tabs_scoped__item.slds-is-active { border-top-color: ${S.base} !important; }
${P} .slds-nav-vertical__item.slds-is-active::before { background-color: ${S.base} !important; }
${P} .bPageBlock { border-top-color: ${S.base} !important; }
${P} .rich-tab-active, ${P} .rich-tabhdr-cell-active { border-top-color: ${S.base} !important; }

${P} .slds-input:focus, ${P} .slds-textarea:focus, ${P} .slds-select:focus,
${P} .slds-combobox__input:focus, ${P} .slds-has-focus { border-color: ${S.ui} !important; box-shadow: 0 0 3px ${S.ui} !important; }
${P} .slds-button:focus { box-shadow: 0 0 3px ${S.ui} !important; }

${P} .slds-checkbox [type="checkbox"]:checked + .slds-checkbox_faux,
${P} .slds-checkbox [type="checkbox"]:checked ~ .slds-checkbox__label .slds-checkbox_faux,
${P} .slds-checkbox [type="checkbox"]:checked + .slds-checkbox__label .slds-checkbox_faux,
${P} .slds-checkbox [type="checkbox"]:indeterminate + .slds-checkbox__label .slds-checkbox_faux {
  background-color: ${S.base} !important; border-color: ${S.base} !important; }
${P} .slds-checkbox [type="checkbox"]:checked + .slds-checkbox__label .slds-checkbox_faux::after,
${P} .slds-checkbox [type="checkbox"]:checked ~ .slds-checkbox__label .slds-checkbox_faux::after,
${P} .slds-checkbox [type="checkbox"]:checked + .slds-checkbox_faux::after { border-color: ${S.on} !important; }
${P} .slds-radio [type="radio"]:checked + .slds-radio__label .slds-radio_faux,
${P} .slds-radio [type="radio"]:checked ~ .slds-radio__label .slds-radio_faux { border-color: ${S.base} !important; }
${P} .slds-radio [type="radio"]:checked + .slds-radio__label .slds-radio_faux::after,
${P} .slds-radio [type="radio"]:checked ~ .slds-radio__label .slds-radio_faux::after { background-color: ${S.base} !important; border-color: ${S.base} !important; }
${P} .slds-checkbox_toggle [type="checkbox"]:checked + .slds-checkbox_faux,
${P} .slds-checkbox_toggle [type="checkbox"]:checked ~ .slds-checkbox_faux_container .slds-checkbox_faux { background-color: ${S.base} !important; border-color: ${S.base} !important; }

${P} .slds-progress-bar__value { background-color: ${S.base} !important; }
${P} .slds-progress__item.slds-is-active .slds-progress__marker,
${P} .slds-progress__item.slds-is-completed .slds-progress__marker { background-color: ${S.base} !important; border-color: ${S.base} !important; }
${P} .slds-path__item.slds-is-current,
${P} .slds-path__item.slds-is-current::before, ${P} .slds-path__item.slds-is-current::after { background-color: ${S.base} !important; }
${P} .slds-path__item.slds-is-current .slds-path__title, ${P} .slds-path__item.slds-is-current .slds-path__stage { color: ${S.on} !important; }
${P} td.slds-is-selected .slds-day, ${P} .slds-is-selected .slds-day { background-color: ${S.base} !important; color: ${S.on} !important; }

${P} ::selection { background: ${S.base}; color: ${S.on}; }
`;
  }

  let styleEl = null;
  function apply(settings) {
    const cfg = Object.assign({}, DEFAULTS, settings);
    if (!cfg.enabled) {
      root.removeAttribute("data-sfdt");
      if (styleEl) styleEl.textContent = "";
      return;
    }
    root.setAttribute("data-sfdt", "");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "sfdt-style";
      (document.head || root).appendChild(styleEl);
    }
    styleEl.textContent = buildCss(cfg);
  }

  // Paint themed on first frame with defaults, then refine from storage.
  apply(DEFAULTS);
  try {
    chrome.storage.sync.get(DEFAULTS, apply);
    chrome.storage.onChanged.addListener((_c, area) => { if (area === "sync") chrome.storage.sync.get(DEFAULTS, apply); });
  } catch (e) { /* storage unavailable in this frame: defaults stay */ }
})();

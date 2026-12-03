const DEFAULTS = { enabled: true, accent: "#4da3ff", surface: "balanced" };
const LEGACY = { midnight: "deep", charcoal: "balanced", slate: "soft" };

const PRESETS = [
  { name: "Sky", hex: "#4da3ff" },
  { name: "Indigo", hex: "#7c8cff" },
  { name: "Violet", hex: "#a78bfa" },
  { name: "Pink", hex: "#f472b6" },
  { name: "Coral", hex: "#fb7185" },
  { name: "Amber", hex: "#fbbf24" },
  { name: "Emerald", hex: "#34d399" },
  { name: "Teal", hex: "#2dd4bf" }
];

const $ = (id) => document.getElementById(id);
const els = {
  enabled: $("enabled"), panel: $("panel"), swatches: $("swatches"),
  picker: $("picker"), hex: $("hex"), reset: $("reset"), hint: $("hint"),
  surfaces: $("surfaces"), dot: $("brandDot")
};

let state = { ...DEFAULTS };

// ---- color helpers (same math as content.js) ----
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v);
const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const mix = (a, b, t) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return "#" + A.map((v, i) => Math.round(v + (hexToRgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");
};
const accentText = (hex, bg = "#1a1d23") => {
  let c = hex, t = 0;
  while (ratio(c, bg) < 4.8 && t < 1) { t += 0.05; c = mix(hex, "#ffffff", t); }
  return c;
};

function paintPopup() {
  const root = document.documentElement.style;
  const onAccent = ratio(state.accent, "#0b0d12") >= ratio(state.accent, "#ffffff") ? "#0b0d12" : "#ffffff";
  root.setProperty("--accent", state.accent);
  root.setProperty("--accent-text", accentText(state.accent));
  root.setProperty("--on-accent", onAccent);

  els.enabled.checked = state.enabled;
  els.panel.classList.toggle("off", !state.enabled);
  els.picker.value = state.accent;
  if (document.activeElement !== els.hex) els.hex.value = state.accent;
  els.hex.classList.remove("invalid");

  els.swatches.querySelectorAll(".swatch").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.hex.toLowerCase() === state.accent.toLowerCase()))
  );
  els.surfaces.querySelectorAll("button").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.surface === state.surface))
  );

  const cr = ratio(accentText(state.accent), "#1a1d23").toFixed(1);
  const adjusted = accentText(state.accent).toLowerCase() !== state.accent.toLowerCase();
  els.hint.textContent = adjusted
    ? `Links and text auto-lighten for readability (${cr}:1 contrast).`
    : `Contrast on cards: ${cr}:1`;
}

function save(patch) {
  state = { ...state, ...patch };
  paintPopup();
  chrome.storage.sync.set(patch);
}

// ---- build UI ----
PRESETS.forEach((p) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "swatch";
  b.style.background = p.hex;
  b.dataset.hex = p.hex;
  b.title = p.name;
  b.setAttribute("role", "radio");
  b.setAttribute("aria-label", p.name);
  b.addEventListener("click", () => save({ accent: p.hex }));
  els.swatches.appendChild(b);
});

els.enabled.addEventListener("change", () => save({ enabled: els.enabled.checked }));
els.picker.addEventListener("input", () => save({ accent: els.picker.value }));
els.hex.addEventListener("input", () => {
  let v = els.hex.value.trim();
  if (v && v[0] !== "#") v = "#" + v;
  if (isHex(v)) save({ accent: v.toLowerCase() });
  else els.hex.classList.add("invalid");
});
els.hex.addEventListener("blur", () => { els.hex.value = state.accent; els.hex.classList.remove("invalid"); });
els.reset.addEventListener("click", () => save({ accent: DEFAULTS.accent, surface: DEFAULTS.surface }));
els.surfaces.querySelectorAll("button").forEach((b) => {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => save({ surface: b.dataset.surface }));
});

chrome.storage.sync.get(DEFAULTS, (s) => {
  state = { ...DEFAULTS, ...s };
  state.surface = LEGACY[state.surface] || state.surface;
  paintPopup();
});

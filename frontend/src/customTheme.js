export const DEFAULT_CUSTOM_COLORS = { background: "#171922", accent: "#a78bfa" };

export function validCustomColors(value) {
  return value && ["background", "accent"].every(key => /^#[0-9a-f]{6}$/i.test(value[key]));
}

function channels(hex) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

function mix(a, b, amount) {
  const target = channels(b);
  return "#" + channels(a).map((v, i) => Math.round(v + (target[i] - v) * amount).toString(16).padStart(2, "0")).join("");
}

function luminance(hex) {
  const [r, g, b] = channels(hex).map(v => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function customThemeStyles({ background, accent }) {
  const light = luminance(background) > 0.179;
  const text = light ? "#101010" : "#ffffff";
  const onAccent = luminance(accent) > 0.179 ? "#101010" : "#ffffff";
  return {
    colorScheme: light ? "light" : "dark",
    "--bg": background, "--side": mix(background, light ? "#000000" : "#000000", 0.08),
    "--surface": mix(background, text, 0.08), "--line": mix(background, text, 0.20),
    "--text": text, "--muted": mix(background, text, 0.70), "--accent": accent,
    "--accent-soft": mix(background, accent, 0.20), "--blue": mix(background, accent, 0.38),
    "--blue-text": text, "--card": mix(background, text, 0.04),
    "--field": mix(background, text, 0.11), "--hover": mix(background, text, 0.15), "--on-accent": onAccent,
  };
}

import { hexLuminance } from "./profile";

export interface Theme {
  id: string;
  name: string;
  accent: string;
  vars: {
    bg: string;
    panel: string;
    surface: string;
    "surface-2": string;
    "surface-hover": string;
    line: string;
    "line-strong": string;
    text: string;
    "text-dim": string;
    "text-faint": string;
  };
}

export const THEMES: Theme[] = [
  {
    id: "black",
    name: "Чёрная",
    accent: "#F2F2F4",
    vars: {
      bg: "#09090A",
      panel: "#050506",
      surface: "#131315",
      "surface-2": "#1B1B1E",
      "surface-hover": "#171719",
      line: "#222226",
      "line-strong": "#2E2E33",
      text: "#EDEDEF",
      "text-dim": "#A0A0A8",
      "text-faint": "#8A8A93",
    },
  },
  {
    id: "midnight",
    name: "Полночь",
    accent: "#8FA3FF",
    vars: {
      bg: "#13151D",
      panel: "#0F1118",
      surface: "#1B1E29",
      "surface-2": "#232736",
      "surface-hover": "#1F2230",
      line: "#2B3040",
      "line-strong": "#394055",
      text: "#E6E8F0",
      "text-dim": "#9AA1B6",
      "text-faint": "#868DA3",
    },
  },
  {
    id: "coal",
    name: "Уголь",
    accent: "#E3B567",
    vars: {
      bg: "#1A1817",
      panel: "#151312",
      surface: "#23201E",
      "surface-2": "#2C2826",
      "surface-hover": "#282422",
      line: "#37322F",
      "line-strong": "#463F3B",
      text: "#EEE9E4",
      "text-dim": "#ABA39C",
      "text-faint": "#978F88",
    },
  },
  {
    id: "pine",
    name: "Хвоя",
    accent: "#7ED6B0",
    vars: {
      bg: "#121816",
      panel: "#0E1311",
      surface: "#1A221F",
      "surface-2": "#222D29",
      "surface-hover": "#1F2824",
      line: "#2C3833",
      "line-strong": "#3A4842",
      text: "#E4EEE9",
      "text-dim": "#98AAA2",
      "text-faint": "#84978F",
    },
  },
  {
    id: "plum",
    name: "Слива",
    accent: "#E59BC6",
    vars: {
      bg: "#18141B",
      panel: "#130F16",
      surface: "#211C25",
      "surface-2": "#2A2430",
      "surface-hover": "#26202B",
      line: "#352E3B",
      "line-strong": "#453C4C",
      text: "#EEE8F1",
      "text-dim": "#A79DAD",
      "text-faint": "#938999",
    },
  },
  {
    id: "graphite",
    name: "Графит",
    accent: "#4CC2FF",
    vars: {
      bg: "#1B1D21",
      panel: "#17191C",
      surface: "#23262B",
      "surface-2": "#2A2E34",
      "surface-hover": "#292C32",
      line: "#32363D",
      "line-strong": "#3D424A",
      text: "#E7E9EC",
      "text-dim": "#9BA1A9",
      "text-faint": "#878D96",
    },
  },
];

/** Запасной цвет, пока не прочитан настоящий акцент Windows (и в браузерном превью) */
export const WINDOWS_ACCENT_FALLBACK = "#4CC2FF";
export const ACCENTS = ["#F2F2F4", "#8FA3FF", "#B48CF2", "#E59BC6", "#F2A65A", "#E3B567", "#7ED6B0", "#5FC9C9", "#4CC2FF"];

/** accent: "theme" | "windows" | "#hex" */
export function applyTheme(themeId: string, accent: string, windowsAccent = WINDOWS_ACCENT_FALLBACK) {
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const hex = accent === "theme" ? theme.accent : accent === "windows" ? windowsAccent : accent;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(theme.vars)) root.setProperty(`--${k}`, v);
  root.setProperty("--accent", hex);
  root.setProperty("--on-accent", hexLuminance(hex) > 0.35 ? "#14161A" : "#FFFFFF");
}

/** Цвет верхней панели окна. mode: "theme" | "windows" | "#hex" */
export function applyTitlebar(mode: string, themeId: string, windowsAccent = WINDOWS_ACCENT_FALLBACK) {
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const root = document.documentElement.style;
  if (mode === "theme") {
    root.setProperty("--tb-bg", theme.vars.panel);
    root.setProperty("--tb-fg", theme.vars.text);
    return;
  }
  const hex = mode === "windows" ? windowsAccent : mode;
  root.setProperty("--tb-bg", hex);
  root.setProperty("--tb-fg", hexLuminance(hex) > 0.35 ? "#14161A" : "#FFFFFF");
}

export function loadSetting(key: string, fallback: string): string {
  try {
    return localStorage.getItem(`svyazka.${key}`) ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveSetting(key: string, value: string) {
  try {
    localStorage.setItem(`svyazka.${key}`, value);
  } catch {
    /* хранилище недоступно — настройка просто не запомнится */
  }
}

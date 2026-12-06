import type { CatalogItem, Category, Profile } from "../types";

/** Почты профиля = записи категории «Почта». Основная — помеченная, иначе первая. */
export function profileEmails(p: Profile, byId: Map<string, CatalogItem>): { primary?: string; others: string[] } {
  const mails = p.entries.filter((e) => byId.get(e.serviceId)?.category === "mail");
  const addr = (i: number) => mails[i].fields.find((f) => f.kind === "login")?.value ?? "";
  if (!mails.length) return { others: [] };
  let pi = mails.findIndex((m) => m.primary);
  if (pi < 0) pi = 0;
  return {
    primary: addr(pi) || undefined,
    others: mails.map((_, i) => (i === pi ? "" : addr(i))).filter(Boolean),
  };
}

/** Уникальные сервисы профиля в порядке каталога */
/** Порядок значков на карточке: сначала почта, потом игры, софт и сайты */
const CARD_ORDER: Category[] = ["mail", "games", "software", "sites"];

/**
 * Сервисы профиля для карточки — в том же порядке, что и записи на странице профиля,
 * с id первой записи каждого сервиса, чтобы по щелчку перейти прямо к ней.
 */
export function profileServices(p: Profile, byId: Map<string, CatalogItem>): { item: CatalogItem; entryId: string }[] {
  const seen = new Set<string>();
  const out: { item: CatalogItem; entryId: string }[] = [];
  for (const cat of CARD_ORDER) {
    for (const e of p.entries) {
      const item = byId.get(e.serviceId);
      if (!item || item.category !== cat || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ item, entryId: e.id });
    }
  }
  return out;
}

export function plural(n: number, forms: [string, string, string]): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

export function hexLuminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function initials(name: string): string {
  const words = name.trim().split(/[\s_\-.]+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function hueOf(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

import type { CatalogItem, Category, Entry, FieldKind, Profile } from "../types";
import { CATEGORY_LABEL } from "../types";
import { FIELD_DEFS, displayValue, makeField, uid } from "./fields";
import { norm } from "./search";

const CATEGORY_BY_LABEL: Record<string, Category> = Object.fromEntries(
  Object.entries(CATEGORY_LABEL).map(([k, v]) => [norm(v), k as Category]),
);

/*
 Формат файла (его же читает импорт):

 # ManagerPassword — экспорт 05.12.2026

 ==== Nightowl ★ ====
 [Почта] Gmail (основная)
 Адрес почты: nightowl@gmail.com
 Пароль: ...

 [Сайты] Мой форум
 Ссылка: https://forum.example
 Логин: ...
*/

export function exportText(profiles: Profile[], byId: Map<string, CatalogItem>): string {
  const out = [`# ManagerPassword — экспорт ${new Date().toLocaleDateString("ru-RU")}`, ""];
  for (const p of profiles) {
    out.push(`==== ${p.name}${p.favorite ? " ★" : ""} ====`);
    for (const e of p.entries) {
      const svc = byId.get(e.serviceId);
      const cat = svc ? CATEGORY_LABEL[svc.category] : "Софт";
      out.push(`[${cat}] ${svc?.name ?? "Неизвестный сервис"}${e.primary ? " (основная)" : ""}`);
      if (svc?.url && svc.category === "sites") out.push(`Ссылка: ${svc.url}`);
      for (const f of e.fields) if (f.value) out.push(`${f.label}: ${displayValue(f)}`);
      out.push("");
    }
    out.push("");
  }
  return out.join("\r\n");
}

export interface ImportResult {
  profiles: Profile[];
  newItems: CatalogItem[];
  entryCount: number;
}

function kindFromLabel(label: string): FieldKind {
  const l = norm(label);
  if (l === "адрес почты" || l === "почта" || l === "email" || l === "e-mail") return "login";
  for (const [kind, def] of Object.entries(FIELD_DEFS)) {
    if (kind !== "custom" && norm(def.label) === l) return kind as FieldKind;
  }
  return "custom";
}

export function parseImport(text: string, catalog: CatalogItem[]): ImportResult {
  const items = [...catalog];
  const newItems: CatalogItem[] = [];
  const profiles: Profile[] = [];
  let profile: Profile | null = null;
  let entry: Entry | null = null;
  let entryCount = 0;

  const findItem = (name: string, cat?: Category) =>
    items.find((i) => norm(i.name) === norm(name) && (!cat || i.category === cat));

  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;

    const head = /^={2,}\s*(.+?)\s*={2,}$/.exec(line);
    if (head) {
      let name = head[1];
      const favorite = name.endsWith("★");
      name = name.replace(/\s*★$/, "").trim();
      profile = { id: uid(), name: name || "Без имени", favorite, entries: [], createdAt: Date.now() };
      profiles.push(profile);
      entry = null;
      continue;
    }

    const svcLine = /^\[([^\]]+)\]\s*(.*?)(\s*\(основная\))?$/.exec(line);
    if (svcLine) {
      if (!profile) {
        profile = { id: uid(), name: "Без имени", favorite: false, entries: [], createdAt: Date.now() };
        profiles.push(profile);
      }
      const cat = CATEGORY_BY_LABEL[norm(svcLine[1])];
      const name = (svcLine[2] || svcLine[1]).trim();
      let item = findItem(name, cat) ?? findItem(name);
      if (!item) {
        item = { id: uid(), category: cat ?? "software", name, icon: { kind: "mono" }, color: "#9BA1A9", custom: true };
        items.push(item);
        newItems.push(item);
      }
      entry = { id: uid(), serviceId: item.id, fields: [], primary: svcLine[3] ? true : undefined };
      profile.entries.push(entry);
      entryCount++;
      continue;
    }

    const field = /^([^:]+?):\s?(.*)$/.exec(line);
    if (field && entry) {
      const label = field[1].trim();
      let value = field[2].trim();
      if (norm(label) === "ссылка") {
        const item = newItems.find((i) => i.id === entry!.serviceId);
        if (item && !item.url) item.url = value;
        continue;
      }
      const kind = kindFromLabel(label);
      const date = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
      if (FIELD_DEFS[kind].input === "date" && date) value = `${date[3]}-${date[2]}-${date[1]}`;
      entry.fields.push(makeField(kind, value, label));
    }
  }
  return { profiles, newItems, entryCount };
}

/**
 * Импорт из другого vault.dat. Сервисы сопоставляем с текущим каталогом по категории и названию,
 * недостающие добавляем как свои. id выдаём новые, чтобы не совпали с уже существующими.
 */
export function importVault(data: { profiles: Profile[]; catalog: CatalogItem[] }, catalog: CatalogItem[]): ImportResult {
  const source = new Map(data.catalog.map((c) => [c.id, c]));
  const newItems: CatalogItem[] = [];
  const ids = new Map<string, string>();
  const resolve = (serviceId: string) => {
    const known = ids.get(serviceId);
    if (known) return known;
    const src = source.get(serviceId);
    let item =
      src && [...catalog, ...newItems].find((c) => c.category === src.category && norm(c.name) === norm(src.name));
    if (!item) {
      item = src
        ? { ...src, id: uid(), custom: true, defaultIcon: undefined }
        : { id: uid(), category: "software", name: "Неизвестный сервис", icon: { kind: "mono" }, color: "#9BA1A9", custom: true };
      newItems.push(item);
    }
    ids.set(serviceId, item.id);
    return item.id;
  };
  const profiles = data.profiles.map((p) => ({
    ...p,
    id: uid(),
    entries: p.entries.map((e) => ({ ...e, id: uid(), serviceId: resolve(e.serviceId) })),
  }));
  return { profiles, newItems, entryCount: profiles.reduce((n, p) => n + p.entries.length, 0) };
}

/** Содержимое записи для сравнения: порядок полей и пустые поля не важны */
function entryKey(e: Entry): string {
  const fields = e.fields
    .filter((f) => f.value)
    .map((f) => {
      const kind = f.kind === "custom" ? kindFromLabel(f.label) : f.kind;
      return JSON.stringify([kind, kind === "custom" ? norm(f.label) : "", displayValue(f)]);
    });
  return JSON.stringify([e.serviceId, ...fields.sort()]);
}

/**
 * Добавить к текущим: профили с тем же ником объединяются. Пропускаются только полностью одинаковые записи,
 * отличающиеся (например, другим паролем) встают сразу после записей того же сервиса.
 */
export function mergeProfiles(current: Profile[], incoming: Profile[]): Profile[] {
  const out = current.map((p) => ({ ...p, entries: [...p.entries] }));
  for (const inc of incoming) {
    const ex = out.find((p) => norm(p.name) === norm(inc.name));
    if (!ex) {
      out.push(inc);
      continue;
    }
    ex.favorite = ex.favorite || inc.favorite;
    const known = new Set(ex.entries.map(entryKey));
    for (const e of inc.entries) {
      const key = entryKey(e);
      if (known.has(key)) continue;
      known.add(key);
      const last = ex.entries.map((x) => x.serviceId).lastIndexOf(e.serviceId);
      // Основная почта в профиле одна: у текущих записей отметку не отбираем
      const keepMain = last >= 0 || ex.entries.some((x) => x.primary);
      const added = e.primary && keepMain ? { ...e, primary: undefined } : e;
      ex.entries.splice(last >= 0 ? last + 1 : ex.entries.length, 0, added);
    }
  }
  return out;
}

/* ---------- Каталог сервисов: названия, ссылки и картинки ---------- */

interface CatalogFileItem {
  category: Category;
  name: string;
  url?: string;
  icon?: string; // data:URL картинки
  color?: string;
}

/** В файл попадают свои сервисы и встроенные, которым поставили свою картинку */
export function exportCatalog(catalog: CatalogItem[]): string {
  const items: CatalogFileItem[] = catalog
    .filter((c) => c.custom || c.icon.kind === "image")
    .map((c) => ({
      category: c.category,
      name: c.name,
      url: c.url,
      icon: c.icon.kind === "image" ? c.icon.src : undefined,
      color: c.color,
    }));
  return JSON.stringify({ type: "ManagerPassword.catalog", version: 1, items }, null, 2);
}

export function parseCatalog(text: string): CatalogFileItem[] {
  const data = JSON.parse(text.replace(/^﻿/, ""));
  if (data?.type !== "ManagerPassword.catalog" || !Array.isArray(data.items)) throw new Error("not a catalog");
  return data.items.filter(
    (i: CatalogFileItem) => i && typeof i.name === "string" && i.name.trim() && i.category in CATEGORY_LABEL,
  );
}

/** Совпадение по категории и названию: обновляем картинку и ссылку, иначе добавляем как свой сервис */
export function mergeCatalog(catalog: CatalogItem[], incoming: CatalogFileItem[]) {
  const out = catalog.map((c) => ({ ...c }));
  let added = 0;
  let updated = 0;
  for (const inc of incoming) {
    const ex = out.find((c) => c.category === inc.category && norm(c.name) === norm(inc.name));
    if (ex) {
      if (inc.icon && !(ex.icon.kind === "image" && ex.icon.src === inc.icon)) {
        if (!ex.custom && !ex.defaultIcon) ex.defaultIcon = ex.icon;
        ex.icon = { kind: "image", src: inc.icon };
        updated++;
      }
      if (inc.url && !ex.url) ex.url = inc.url;
    } else {
      out.push({
        id: uid(),
        category: inc.category,
        name: inc.name.trim(),
        url: inc.url,
        icon: inc.icon ? { kind: "image", src: inc.icon } : { kind: "mono" },
        color: inc.color ?? "#9BA1A9",
        custom: true,
      });
      added++;
    }
  }
  return { catalog: out, added, updated };
}

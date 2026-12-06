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

/** Добавить к текущим: профили с тем же ником объединяются, повторы (сервис + логин) пропускаются */
export function mergeProfiles(current: Profile[], incoming: Profile[]): Profile[] {
  const out = current.map((p) => ({ ...p, entries: [...p.entries] }));
  const loginOf = (e: Entry) => e.fields.find((f) => f.kind === "login")?.value ?? "";
  for (const inc of incoming) {
    const ex = out.find((p) => norm(p.name) === norm(inc.name));
    if (!ex) {
      out.push(inc);
      continue;
    }
    ex.favorite = ex.favorite || inc.favorite;
    for (const e of inc.entries) {
      const dup = ex.entries.some((x) => x.serviceId === e.serviceId && loginOf(x) === loginOf(e));
      if (!dup) ex.entries.push(e);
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

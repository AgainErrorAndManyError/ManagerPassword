import { invoke, isTauri } from "@tauri-apps/api/core";
import type { CatalogItem, Profile } from "../types";
import { DEFAULT_CATALOG } from "../data/catalog";

/** Запущено как приложение (Tauri), а не в браузерном превью */
export const NATIVE = isTauri();

const VAULT_TYPE = "ManagerPassword.vault";
const VAULT_VERSION = 1;

export interface VaultData {
  profiles: Profile[];
  catalog: CatalogItem[];
  /** id встроенных сервисов, которые пользователь удалил: при обновлении приложения они не вернутся сами */
  removedDefaults: string[];
}

interface VaultFile extends VaultData {
  type: typeof VAULT_TYPE;
  version: number;
  savedAt: string;
}

/**
 * Встроенные сервисы берём из текущей версии приложения (вдруг их стало больше),
 * а из файла — только то, что поменял пользователь: название, ссылку и свою иконку.
 * Удалённые пользователем встроенные сервисы не возвращаем. Свои сервисы — как есть.
 */
export function restoreCatalog(stored: CatalogItem[], removed: string[] = []): CatalogItem[] {
  const byId = new Map(stored.map((c) => [c.id, c]));
  const builtIn = DEFAULT_CATALOG.filter((d) => !removed.includes(d.id)).map((d) => {
    const s = byId.get(d.id);
    if (!s || s.custom) return d;
    return {
      ...d,
      name: s.name || d.name,
      url: s.url ?? d.url,
      ...(s.defaultIcon ? { icon: s.icon, defaultIcon: d.icon } : {}),
    };
  });
  const builtInIds = new Set(DEFAULT_CATALOG.map((d) => d.id));
  return [...builtIn, ...stored.filter((c) => c.custom && !builtInIds.has(c.id))];
}

/** null — хранилища ещё нет (первый запуск). Ошибка — файл есть, но прочитать его нельзя. */
export async function loadVault(): Promise<VaultData | null> {
  const json = await invoke<string | null>("vault_load");
  return json === null ? null : parseVault(json);
}

export function parseVault(json: string): VaultData {
  let data: Partial<VaultFile>;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Файл хранилища повреждён: внутри не JSON.");
  }
  if (data.type !== VAULT_TYPE || !Array.isArray(data.profiles) || !Array.isArray(data.catalog)) {
    throw new Error("Файл хранилища повреждён или сохранён другой программой.");
  }
  if ((data.version ?? 0) > VAULT_VERSION) {
    throw new Error("Хранилище сохранено более новой версией ManagerPassword. Обновите приложение.");
  }
  const removedDefaults = Array.isArray(data.removedDefaults) ? data.removedDefaults : [];
  return { profiles: data.profiles, catalog: restoreCatalog(data.catalog, removedDefaults), removedDefaults };
}

/**
 * Сохранения идут строго по очереди: если во время записи пришли новые изменения,
 * после неё запишется только самое свежее состояние.
 */
let pending: string | null = null;
let running: Promise<void> | null = null;

export function saveVault(data: VaultData, onError: (message: string) => void, onSaved?: () => void) {
  const file: VaultFile = { type: VAULT_TYPE, version: VAULT_VERSION, savedAt: new Date().toISOString(), ...data };
  pending = JSON.stringify(file);
  if (running) return;
  running = (async () => {
    while (pending !== null) {
      const json = pending;
      pending = null;
      try {
        await invoke("vault_save", { json });
        onSaved?.();
      } catch (e) {
        onError(String(e));
      }
    }
    running = null;
  })();
}

/** Дождаться, пока последние изменения лягут на диск */
export function flushVault(): Promise<void> {
  return running ?? Promise.resolve();
}

export interface VaultInfo {
  dir: string;
  backups: number;
  /** Данные лежат не в стандартной папке */
  custom: boolean;
  /** Задан пароль восстановления */
  recovery: boolean;
}

export const vaultInfo = () => invoke<VaultInfo>("vault_info");
/** Перенести данные: reset — обратно в стандартную папку, иначе откроется выбор папки. false — передумали */
export const moveVault = (reset: boolean) => invoke<boolean>("vault_move", { reset });
/** Указать папку, где уже лежит vault.dat */
export const locateVault = () => invoke<boolean>("vault_locate");
/** Пароль восстановления: с ним vault.dat открывается в любой Windows */
export const setRecovery = (password: string) => invoke<void>("vault_set_recovery", { password });
export const clearRecovery = () => invoke<void>("vault_clear_recovery");
/** Своё хранилище не открылось: подойдёт ли пароль, и открыть им (дальше пароль на этом ПК не нужен) */
export const vaultRecoverable = () => invoke<boolean>("vault_recoverable");
export const unlockVault = (password: string) => invoke<void>("vault_unlock", { password });
/** Чужой vault.dat для импорта. json = null — нужен пароль */
export const pickVault = () => invoke<{ path: string; json: string | null } | null>("vault_pick");
export const readVault = (path: string, password: string) => invoke<string>("vault_read", { path, password });
export const revealVault = () => invoke<void>("vault_reveal");
export const systemAccent = () => invoke<string | null>("system_accent");

/**
 * Сохранить текстовый файл. В приложении — через окно «Сохранить как»,
 * в браузерном превью — обычной загрузкой. Возвращает false, если пользователь передумал.
 */
export async function saveTextFile(text: string, filename: string, kind: "txt" | "json"): Promise<boolean> {
  const contents = kind === "txt" ? "﻿" + text.replace(/\r?\n/g, "\r\n") : text;
  if (NATIVE) {
    const path = await invoke<string | null>("export_file", {
      name: filename,
      contents,
      filter: kind === "txt" ? "Текстовый файл" : "Каталог ManagerPassword",
      ext: kind,
    });
    return path !== null;
  }
  const blob = new Blob([contents], { type: kind === "txt" ? "text/plain;charset=utf-8" : "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

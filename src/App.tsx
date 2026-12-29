import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, FolderInput, FolderOpen, Gamepad2, Globe, LayoutGrid, Mail, RotateCw, Settings as SettingsIcon, Star, TriangleAlert } from "lucide-react";
import type { CatalogItem, Entry, Profile } from "./types";
import { DEFAULT_CATALOG } from "./data/catalog";
import { DEMO_PROFILES } from "./data/demo";
import { uid } from "./lib/fields";
import { ACCENTS, WINDOWS_ACCENT_FALLBACK, applyTheme, applyTitlebar, loadSetting, saveSetting } from "./lib/themes";
import { withTransition } from "./lib/motion";
import { exportCatalog, exportText, mergeCatalog, mergeProfiles, type ImportResult } from "./lib/transfer";
import {
  NATIVE,
  clearRecovery,
  flushVault,
  loadVault,
  locateVault,
  moveVault,
  revealVault,
  saveTextFile,
  saveVault,
  setRecovery,
  systemAccent,
  unlockVault,
  vaultRecoverable,
} from "./lib/vault";
import { plural } from "./lib/profile";
import { Home, type HomeFilters, type Section } from "./components/Home";
import { ProfilePage } from "./components/ProfilePage";
import { DrawerClosing, EntryEditor, ProfileEditor } from "./components/Editors";
import { Settings, type SettingsTab } from "./components/Settings";
import { TooltipLayer } from "./components/ui";
import { RecoveryPrompt } from "./components/Recovery";
import { Titlebar } from "./components/Titlebar";
import "./styles.css";

type View = { name: "home" } | { name: "profile"; id: string } | { name: "settings" };
type DrawerState = null | { type: "profile"; id?: string } | { type: "entry"; profileId: string; entryId?: string };

type NavItem = { id: Section; label: string; Icon: typeof Star };
const NAV_MAIN: NavItem[] = [
  { id: "all", label: "Все профили", Icon: LayoutGrid },
  { id: "fav", label: "Избранные", Icon: Star },
];
const NAV_CATEGORIES: NavItem[] = [
  { id: "games", label: "Игры", Icon: Gamepad2 },
  { id: "software", label: "Софт", Icon: AppWindow },
  { id: "sites", label: "Сайты", Icon: Globe },
  { id: "mail", label: "Почта", Icon: Mail },
];

const DRAWER_EXIT_MS = 180;

/** loading — читаем хранилище; error — файл есть, но не открылся (тогда ничего не сохраняем, чтобы не затереть его) */
type VaultStatus = { state: "loading" } | { state: "ready" } | { state: "error"; message: string; recoverable: boolean };

export default function App() {
  // В браузерном превью — демо-профили; в приложении — то, что лежит в хранилище
  const [profiles, setProfiles] = useState<Profile[]>(NATIVE ? [] : DEMO_PROFILES);
  const [catalog, setCatalog] = useState<CatalogItem[]>(DEFAULT_CATALOG);
  const [view, setView] = useState<View>({ name: "home" });
  const [section, setSection] = useState<Section>("all");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<HomeFilters>({ services: [], sort: "name", favFirst: true });
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const [theme, setTheme] = useState(() => loadSetting("theme", "black"));
  const [accent, setAccent] = useState(() => loadSetting("accent", "theme"));
  const [titlebar, setTitlebar] = useState(() => {
    const saved = loadSetting("titlebar", "theme");
    return saved === "windows" || ACCENTS.includes(saved) ? saved : "theme";
  });
  const [windowsAccent, setWindowsAccent] = useState(WINDOWS_ACCENT_FALLBACK);
  /** Встроенные сервисы, которые пользователь удалил из каталога */
  const [removedDefaults, setRemovedDefaults] = useState<string[]>([]);
  const [vault, setVault] = useState<VaultStatus>({ state: NATIVE ? "loading" : "ready" });
  const [saveError, setSaveError] = useState("");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("look");
  const [locateError, setLocateError] = useState("");
  /** Первое изменение состояния после загрузки — это сама загрузка, её сохранять не нужно */
  const skipSave = useRef(true);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [newEntryId, setNewEntryId] = useState<string>();
  const closeTimer = useRef<number | undefined>(undefined);

  const byId = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  /** Сколько записей ссылается на каждый сервис — такие сервисы нельзя удалить из каталога */
  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of profiles) for (const e of p.entries) m.set(e.serviceId, (m.get(e.serviceId) ?? 0) + 1);
    return m;
  }, [profiles]);

  useEffect(() => {
    applyTheme(theme, accent, windowsAccent);
    applyTitlebar(titlebar, theme, windowsAccent);
    saveSetting("theme", theme);
    saveSetting("accent", accent);
    saveSetting("titlebar", titlebar);
  }, [theme, accent, titlebar, windowsAccent]);

  // Загрузка хранилища при старте
  useEffect(() => {
    if (!NATIVE) return;
    loadVault()
      .then((data) => {
        if (data) {
          setProfiles(data.profiles);
          setCatalog(data.catalog);
          setRemovedDefaults(data.removedDefaults);
        } else {
          skipSave.current = false; // первый запуск: файла ещё нет, создадим при первом изменении
        }
        setVault({ state: "ready" });
      })
      .catch(async (e) => {
        const recoverable = await vaultRecoverable().catch(() => false);
        setVault({ state: "error", message: e instanceof Error ? e.message : String(e), recoverable });
      });
  }, []);

  // Автосохранение: каждое изменение профилей или каталога сразу шифруется и пишется на диск
  useEffect(() => {
    if (!NATIVE || vault.state !== "ready") return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    saveVault({ profiles, catalog, removedDefaults }, (msg) => setSaveError(msg), () => setSaveError(""));
  }, [profiles, catalog, removedDefaults, vault.state]);

  // Цвет акцента Windows: при старте и при возврате в окно (вдруг его поменяли в параметрах)
  useEffect(() => {
    if (!NATIVE) return;
    const read = () => systemAccent().then((c) => c && setWindowsAccent(c), () => {});
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!newEntryId) return;
    const t = window.setTimeout(() => setNewEntryId(undefined), 1200);
    return () => window.clearTimeout(t);
  }, [newEntryId]);

  const notify = useCallback((text: string) => setToast({ id: Date.now(), text }), []);

  const copy = useCallback(
    (value: string, label: string) => {
      navigator.clipboard.writeText(value).catch(() => {});
      notify(`${label}: скопировано`);
    },
    [notify],
  );

  const mainRef = useRef<HTMLElement>(null);
  const homeScroll = useRef(0);
  /**
   * Смена экрана. В профиль/настройки — список плавно «улетает» наверх;
   * назад к профилям — возвращаемся туда, где были.
   */
  /** Запись, к которой нужно прокрутить только что открытый профиль (щелчок по значку на карточке) */
  const [focusEntry, setFocusEntry] = useState<string>();

  /** При уходе из профиля аватар не перелетает в карточку, какой бы кнопкой ни вышли; при открытии — перелетает */
  const setAvatarMorph = (on: boolean) => document.documentElement.classList.toggle("vt-back", !on);

  const go = (next: View, entryId?: string) => {
    // повторное нажатие на открытый раздел ничего не делает — без лишней анимации
    if (next.name === view.name && (next.name !== "profile" || (view.name === "profile" && view.id === next.id))) return;
    const main = mainRef.current;
    const fromHome = view.name === "home";
    if (main && fromHome) homeScroll.current = main.scrollTop;
    setAvatarMorph(view.name !== "profile");
    withTransition(() => {
      setView(next);
      setFocusEntry(entryId);
      if (main && next.name === "home") main.scrollTop = homeScroll.current;
      // к записи профиль прокрутит сам, начиная с верха страницы
      if (main && entryId) main.scrollTop = 0;
    }, "page");
    if (main && next.name !== "home" && !entryId) {
      requestAnimationFrame(() => main.scrollTo({ top: 0, behavior: "smooth" }));
    }
  };

  const openDrawer = (d: DrawerState) => {
    window.clearTimeout(closeTimer.current);
    setDrawerClosing(false);
    setDrawer(d);
  };
  const closeDrawer = useCallback(() => {
    setDrawerClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setDrawer(null);
      setDrawerClosing(false);
    }, DRAWER_EXIT_MS);
  }, []);

  /** Дописать последние изменения на диск (и создать файл, если его ещё не было) */
  const saveNow = () => {
    saveVault({ profiles, catalog, removedDefaults }, setSaveError);
    return flushVault();
  };

  const patchProfile = (id: string, fn: (p: Profile) => Profile) => setProfiles((ps) => ps.map((p) => (p.id === id ? fn(p) : p)));
  const toggleFavorite = (id: string) => withTransition(() => patchProfile(id, (p) => ({ ...p, favorite: !p.favorite })));

  const current = view.name === "profile" ? profiles.find((p) => p.id === view.id) : undefined;

  const saveEntry = (profileId: string, entry: Entry, newItem?: CatalogItem) => {
    const editing = drawer?.type === "entry" && !!drawer.entryId;
    if (newItem) setCatalog((c) => [...c, newItem]);
    patchProfile(profileId, (p) => {
      const exists = p.entries.some((e) => e.id === entry.id);
      return { ...p, entries: exists ? p.entries.map((e) => (e.id === entry.id ? entry : e)) : [...p.entries, entry] };
    });
    setNewEntryId(entry.id);
    closeDrawer();
    notify(editing ? "Запись сохранена" : "Запись добавлена");
  };

  const importData = (res: ImportResult, mode: "merge" | "replace") => {
    setCatalog((c) => [...c, ...res.newItems]);
    setProfiles((ps) => (mode === "replace" ? res.profiles : mergeProfiles(ps, res.profiles)));
    notify(
      `Импортировано: ${res.profiles.length} ${plural(res.profiles.length, ["профиль", "профиля", "профилей"])}`,
    );
  };

  const editingProfile = drawer?.type === "profile" && drawer.id ? profiles.find((p) => p.id === drawer.id) : undefined;
  const editingEntryProfile = drawer?.type === "entry" ? profiles.find((p) => p.id === drawer.profileId) : undefined;
  const editingEntry =
    drawer?.type === "entry" && drawer.entryId ? editingEntryProfile?.entries.find((e) => e.id === drawer.entryId) : undefined;

  const navButton = ({ id, label, Icon }: NavItem) => (
    <button
      key={id}
      className="nav-item"
      data-tip={label}
      aria-label={label}
      aria-current={view.name === "home" && section === id ? "page" : undefined}
      onClick={() => {
        if (view.name === "home" && section === id) return;
        setAvatarMorph(view.name !== "profile");
        withTransition(
          () => {
            setSection(id);
            setFilters((f) => ({ ...f, services: [] }));
            setView({ name: "home" });
          },
          view.name === "home" ? undefined : "page",
        );
      }}
    >
      <Icon size={17} />
      <span className="nav-text">{label}</span>
    </button>
  );

  if (vault.state === "loading")
    return (
      <>
        <Titlebar />
        <div className="app app-loading" aria-busy="true" />
      </>
    );

  if (vault.state === "error") {
    return (
      <>
      <Titlebar />
      <div className="app app-fatal">
        <div className="fatal-card" role="alert">
          <TriangleAlert size={28} className="fatal-icon" />
          <h1 className="fatal-title">{vault.recoverable ? "Введите пароль восстановления" : "Не удалось открыть хранилище"}</h1>
          <p className="fatal-text">
            {vault.recoverable
              ? "Файл создан в другой Windows. После ввода пароля он откроется здесь, и дальше пароль не понадобится."
              : vault.message}
          </p>
          {vault.recoverable && (
            <RecoveryPrompt
              action="Открыть"
              onSubmit={async (password) => {
                await unlockVault(password);
                location.reload();
              }}
            />
          )}
          <p className="fatal-text">
            Файл не тронут, приложение ничего в него не запишет. Рядом с ним в папке backups лежат резервные копии
            за последние дни: можно закрыть приложение и заменить vault.dat одной из них. Если папку с данными
            перенесли или переименовали, укажите её заново.
          </p>
          {locateError && <p className="form-error">{locateError}</p>}
          <div className="fatal-actions">
            <button className="btn" onClick={() => revealVault().catch(() => {})}>
              <FolderOpen size={15} /> Открыть папку
            </button>
            <button
              className="btn"
              onClick={() => locateVault().then((ok) => ok && location.reload(), (e) => setLocateError(String(e)))}
            >
              <FolderInput size={15} /> Указать папку
            </button>
            <button className="btn btn-primary" onClick={() => location.reload()}>
              <RotateCw size={15} /> Попробовать снова
            </button>
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
    <Titlebar />
    <div className="app">
      <nav className="sidebar" aria-label="Разделы">
        <div className="nav-group">{NAV_MAIN.map(navButton)}</div>
        <div className="nav-group" role="group" aria-labelledby="nav-cat">
          <span id="nav-cat" className="nav-label">
            Категории
          </span>
          {NAV_CATEGORIES.map(navButton)}
        </div>
        <div className="sidebar-spacer" />
        <button
          className="nav-item"
          data-tip="Настройки"
          aria-label="Настройки"
          aria-current={view.name === "settings" ? "page" : undefined}
          onClick={() => go({ name: "settings" })}
        >
          <SettingsIcon size={17} />
          <span className="nav-text">Настройки</span>
        </button>
      </nav>

      <main className="main" ref={mainRef}>
        {view.name === "home" && (
          <Home
            profiles={profiles}
            catalog={catalog}
            byId={byId}
            section={section}
            query={query}
            setQuery={setQuery}
            filters={filters}
            setFilters={setFilters}
            onOpen={(id, entryId) => go({ name: "profile", id }, entryId)}
            onToggleFavorite={toggleFavorite}
            onAddProfile={() => openDrawer({ type: "profile" })}
            onOpenImport={() => {
              setSettingsTab("data");
              go({ name: "settings" });
            }}
          />
        )}

        {view.name === "profile" && current && (
          <ProfilePage
            profile={current}
            byId={byId}
            newEntryId={newEntryId}
            focusEntryId={focusEntry}
            onBack={() => go({ name: "home" })}
            onToggleFavorite={() => patchProfile(current.id, (p) => ({ ...p, favorite: !p.favorite }))}
            onEdit={() => openDrawer({ type: "profile", id: current.id })}
            onDelete={() => {
              withTransition(() => {
                setProfiles((ps) => ps.filter((p) => p.id !== current.id));
                setView({ name: "home" });
              }, "page");
              notify(`Профиль «${current.name}» удалён`);
            }}
            onAddEntry={() => openDrawer({ type: "entry", profileId: current.id })}
            onEditEntry={(entryId) => openDrawer({ type: "entry", profileId: current.id, entryId })}
            onDeleteEntry={(entryId) => {
              withTransition(() =>
                patchProfile(current.id, (p) => ({ ...p, entries: p.entries.filter((e) => e.id !== entryId) })),
              );
              notify("Запись удалена");
            }}
            onSetPrimary={(entryId) =>
              withTransition(() =>
                patchProfile(current.id, (p) => ({
                  ...p,
                  entries: p.entries.map((e) =>
                    byId.get(e.serviceId)?.category === "mail" ? { ...e, primary: e.id === entryId } : e,
                  ),
                })),
              )
            }
            onReorder={(ids, animate) => {
              const apply = () =>
                patchProfile(current.id, (p) => {
                  const byEntry = new Map(p.entries.map((e) => [e.id, e]));
                  const moved = new Set(ids);
                  let i = 0;
                  // записи этой категории встают в новом порядке на свои же места в общем списке
                  let entries = p.entries.map((e) => (moved.has(e.id) ? byEntry.get(ids[i++])! : e));
                  // без явной отметки основной считается первая почта: закрепляем её, чтобы порядок её не менял
                  const mails = p.entries.filter((e) => byId.get(e.serviceId)?.category === "mail");
                  if (mails.length && !mails.some((m) => m.primary) && moved.has(mails[0].id)) {
                    entries = entries.map((e) => (e.id === mails[0].id ? { ...e, primary: true } : e));
                  }
                  return { ...p, entries };
                });
              if (animate) withTransition(apply);
              else apply();
            }}
            onCopy={copy}
          />
        )}

        {view.name === "settings" && (
          <Settings
            tab={settingsTab}
            setTab={(tab) => {
              setSettingsTab(tab);
              if (mainRef.current) mainRef.current.scrollTop = 0;
            }}
            theme={theme}
            setTheme={(id) => withTransition(() => setTheme(id))}
            accent={accent}
            setAccent={(a) => withTransition(() => setAccent(a))}
            windowsAccent={windowsAccent}
            catalog={catalog}
            onAddItem={(item) => {
              setCatalog((c) => [...c, item]);
              notify(`«${item.name}» добавлен в каталог`);
            }}
            usage={usage}
            onSetRecovery={async (password) => {
              await saveNow();
              await setRecovery(password);
              notify("Пароль восстановления сохранён");
            }}
            onClearRecovery={async () => {
              await saveNow();
              await clearRecovery();
              notify("Пароль восстановления убран");
            }}
            onMoveData={async (reset) => {
              await saveNow();
              const moved = await moveVault(reset);
              if (moved) notify("Папка с данными изменена");
            }}
            titlebar={titlebar}
            setTitlebar={setTitlebar}
            onRemoveItem={(id) => {
              const item = byId.get(id);
              if (!item || usage.get(id)) return;
              setCatalog((c) => c.filter((x) => x.id !== id));
              if (!item.custom) setRemovedDefaults((r) => [...r, id]);
              notify(`«${item.name}» удалён из каталога`);
            }}
            removedDefaults={removedDefaults.length}
            onRestoreDefaults={() => {
              const back = DEFAULT_CATALOG.filter((d) => removedDefaults.includes(d.id));
              // встроенные — в исходном порядке, свои сервисы — после них, как были
              const order = new Map(DEFAULT_CATALOG.map((d, i) => [d.id, i]));
              setCatalog((c) =>
                [...c, ...back].sort((x, y) => (order.get(x.id) ?? Infinity) - (order.get(y.id) ?? Infinity)),
              );
              setRemovedDefaults([]);
              notify(`Возвращено: ${back.length} ${plural(back.length, ["сервис", "сервиса", "сервисов"])}`);
            }}
            onExport={async () => {
              try {
                if (await saveTextFile(exportText(profiles, byId), "ManagerPassword-export.txt", "txt")) notify("Экспортировано в txt");
              } catch (e) {
                notify(`Не удалось сохранить файл: ${e}`);
              }
            }}
            onImport={importData}
            onUpdateItem={(id, patch) => setCatalog((c) => c.map((x) => (x.id === id ? { ...x, ...patch } : x)))}
            onExportCatalog={async () => {
              try {
                if (await saveTextFile(exportCatalog(catalog), "ManagerPassword-catalog.json", "json")) notify("Каталог экспортирован");
              } catch (e) {
                notify(`Не удалось сохранить файл: ${e}`);
              }
            }}
            onImportCatalog={(items) => {
              const res = mergeCatalog(catalog, items);
              setCatalog(res.catalog);
              notify(`Каталог: добавлено ${res.added}, обновлено ${res.updated}`);
            }}
          />
        )}
      </main>

      <DrawerClosing.Provider value={drawerClosing}>
        {drawer?.type === "profile" && (
          <ProfileEditor
            initial={editingProfile}
            onClose={closeDrawer}
            onSave={({ name, avatar }) => {
              if (editingProfile) {
                patchProfile(editingProfile.id, (p) => ({ ...p, name, avatar }));
                notify("Профиль сохранён");
                closeDrawer();
              } else {
                const p: Profile = { id: uid(), name, avatar, favorite: false, entries: [], createdAt: Date.now() };
                setProfiles((ps) => [...ps, p]);
                setDrawer(null);
                go({ name: "profile", id: p.id });
                notify("Профиль создан");
              }
            }}
          />
        )}

        {drawer?.type === "entry" && editingEntryProfile && (
          <EntryEditor
            catalog={catalog}
            initial={editingEntry}
            onClose={closeDrawer}
            onSave={(entry, item) => saveEntry(editingEntryProfile.id, entry, item)}
          />
        )}
      </DrawerClosing.Provider>

      <TooltipLayer />

      {saveError && (
        <div className="save-error" role="alert">
          <TriangleAlert size={16} />
          <span>Изменения не сохранились: {saveError}</span>
        </div>
      )}

      {toast && (
        <div key={toast.id} className="toast" role="status">
          {toast.text}
        </div>
      )}
    </div>
    </>
  );
}

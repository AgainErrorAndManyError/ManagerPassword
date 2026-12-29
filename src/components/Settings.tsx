import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppWindow, Database, Download, FolderInput, FolderOpen, Gamepad2, Globe, ImageUp, LayoutList, Mail, Palette, Pencil, Plus, RotateCcw, Trash2, Undo2, Upload } from "lucide-react";
import type { CatalogItem, Category } from "../types";
import { CATEGORIES } from "../types";
import { ACCENTS, THEMES } from "../lib/themes";
import { NATIVE, parseVault, pickVault, readVault, revealVault, vaultInfo, type VaultInfo } from "../lib/vault";
import { importVault, parseCatalog, parseImport, type ImportResult } from "../lib/transfer";
import { plural, readFileAsDataUrl } from "../lib/profile";
import { NewServiceForm, draftFromItem, draftToItem, draftToPatch, type NewServiceDraft } from "./Editors";
import { ConfirmButton, ServiceIcon } from "./ui";
import { RecoveryPrompt, RecoverySettings } from "./Recovery";

/** Те же иконки, что в боковом меню */
const CATEGORY_ICON: Record<Category, typeof Mail> = { games: Gamepad2, software: AppWindow, sites: Globe, mail: Mail };

export type SettingsTab = "look" | "catalog" | "data";
const TABS: { id: SettingsTab; label: string; Icon: typeof Palette }[] = [
  { id: "look", label: "Вид", Icon: Palette },
  { id: "catalog", label: "Каталог", Icon: LayoutList },
  { id: "data", label: "Данные", Icon: Database },
];

export function Settings({
  tab,
  setTab,
  theme,
  setTheme,
  accent,
  setAccent,
  windowsAccent,
  titlebar,
  setTitlebar,
  catalog,
  usage,
  removedDefaults,
  onRestoreDefaults,
  onAddItem,
  onRemoveItem,
  onExport,
  onImport,
  onUpdateItem,
  onExportCatalog,
  onImportCatalog,
  onMoveData,
  onSetRecovery,
  onClearRecovery,
}: {
  tab: SettingsTab;
  setTab: (tab: SettingsTab) => void;
  theme: string;
  setTheme: (id: string) => void;
  accent: string;
  setAccent: (a: string) => void;
  windowsAccent: string;
  titlebar: string;
  setTitlebar: (mode: string) => void;
  catalog: CatalogItem[];
  /** Сколько записей использует каждый сервис */
  usage: Map<string, number>;
  /** Сколько встроенных сервисов удалено */
  removedDefaults: number;
  onRestoreDefaults: () => void;
  onAddItem: (item: CatalogItem) => void;
  onRemoveItem: (id: string) => void;
  onExport: () => void;
  onImport: (result: ImportResult, mode: "merge" | "replace") => void;
  onUpdateItem: (id: string, patch: Partial<CatalogItem>) => void;
  onExportCatalog: () => void;
  onImportCatalog: (items: ReturnType<typeof parseCatalog>) => void;
  /** Перенести данные в другую папку; reset — обратно в стандартную */
  onMoveData: (reset: boolean) => Promise<void>;
  onSetRecovery: (password: string) => Promise<void>;
  onClearRecovery: () => Promise<void>;
}) {
  const catalogFileRef = useRef<HTMLInputElement>(null);
  const iconFileRef = useRef<HTMLInputElement>(null);
  const iconTarget = useRef<string | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const pickIcon = (id: string) => {
    iconTarget.current = id;
    iconFileRef.current?.click();
  };
  /** Категория каталога, которая сейчас показана */
  const [category, setCategory] = useState<Category>("games");
  /** Открытая форма каталога: новый сервис в категории или правка существующего */
  const [form, setForm] = useState<{ category: Category; item?: CatalogItem } | null>(null);
  const [draft, setDraft] = useState<NewServiceDraft>({ name: "", url: "" });
  const openForm = (category: Category, item?: CatalogItem) => {
    setForm({ category, item });
    setDraft(item ? draftFromItem(item) : { name: "", url: "" });
  };
  const submitForm = () => {
    if (!form || !draft.name.trim() || draft.cropping) return;
    if (form.item) onUpdateItem(form.item.id, draftToPatch(form.item, draft));
    else onAddItem(draftToItem(form.category, draft));
    setForm(null);
  };
  const [pending, setPending] = useState<(ImportResult & { file: string }) | null>(null);
  const [importError, setImportError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState<VaultInfo | null>(null);
  useEffect(() => {
    if (NATIVE) vaultInfo().then(setInfo, () => {});
  }, []);
  const [moveError, setMoveError] = useState("");
  const [moving, setMoving] = useState(false);
  const moveData = async (reset: boolean) => {
    if (moving) return;
    setMoving(true);
    setMoveError("");
    try {
      await onMoveData(reset);
      setInfo(await vaultInfo());
    } catch (e) {
      setMoveError(String(e));
    } finally {
      setMoving(false);
    }
  };
  /** Чужой vault.dat, для которого ждём пароль */
  const [locked, setLocked] = useState<string | null>(null);
  const showVault = (json: string, path: string) => {
    setPending({ ...importVault(parseVault(json), catalog), file: path });
    setLocked(null);
  };
  const openVaultFile = async () => {
    setImportError("");
    setPending(null);
    setLocked(null);
    try {
      const picked = await pickVault();
      if (!picked) return;
      if (picked.json === null) setLocked(picked.path);
      else showVault(picked.json, picked.path);
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e));
    }
  };
  // результат выбора файла появляется под списком — прокручиваем к нему, чтобы не искать
  const importRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pending || locked || importError) importRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [pending, locked, importError]);
  const currentTheme = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  const readFile = async (file: File) => {
    setImportError("");
    setLocked(null);
    const res = parseImport(await file.text(), catalog);
    if (!res.profiles.length) {
      setPending(null);
      setImportError("В файле не нашлось профилей. Выберите txt, сохранённый кнопкой «Экспортировать».");
      return;
    }
    setPending({ ...res, file: file.name });
  };

  const chooseCategory = (id: Category) => {
    if (id === category) return;
    setCategory(id);
    setForm(null);
  };
  const items = catalog.filter((c) => c.category === category);
  const categoryLabel = CATEGORIES.find((c) => c.id === category)!.label;

  const serviceForm = form && (
    <div className="catalog-add">
      <p className="catalog-add-title">{form.item ? `Изменить «${form.item.name}»` : `Новый сервис: ${categoryLabel.toLowerCase()}`}</p>
      <NewServiceForm category={form.category} draft={draft} setDraft={setDraft} base={form.item} />
      {!draft.cropping && (
        <div className="catalog-add-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>
            Отмена
          </button>
          <button className="btn btn-primary btn-sm" disabled={!draft.name.trim()} onClick={submitForm}>
            {form.item ? "Сохранить" : "Добавить в каталог"}
          </button>
        </div>
      )}
    </div>
  );

  const swatches = (label: string, value: string, set: (v: string) => void, themeColor: string) => (
    <div className="swatches" role="radiogroup" aria-label={label}>
      <button role="radio" aria-checked={value === "theme"} className="swatch swatch-wide" onClick={() => set("theme")}>
        <span className="swatch-dot swatch-dot-ring" style={{ background: themeColor }} />
        Как в теме
      </button>
      <button role="radio" aria-checked={value === "windows"} className="swatch swatch-wide" onClick={() => set("windows")}>
        <span className="swatch-dot" style={{ background: windowsAccent }} />
        Как в Windows
      </button>
      <span className="swatch-row">
        {ACCENTS.map((c) => (
          <button key={c} role="radio" aria-checked={value === c} aria-label={`Цвет ${c}`} className="swatch" onClick={() => set(c)}>
            <span className="swatch-dot" style={{ background: c }} />
          </button>
        ))}
      </span>
    </div>
  );

  return (
    <>
      <header className="topbar">
        <h1 className="page-title">Настройки</h1>
        <div className="settings-tabs" role="tablist" aria-label="Разделы настроек">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} role="tab" aria-selected={tab === id} className="settings-tab" onClick={() => tab !== id && setTab(id)}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
      </header>

      {tab === "look" && (
        <div className="content settings" role="tabpanel" aria-label="Вид">
          <section className="settings-block">
            <h2 className="block-title">Тема</h2>
            <div className="themes" role="radiogroup" aria-label="Тема">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={theme === t.id}
                  className="theme-tile"
                  onClick={() => setTheme(t.id)}
                  style={{ background: t.vars.bg, borderColor: theme === t.id ? t.accent : t.vars.line }}
                >
                  <span className="theme-preview" style={{ background: t.vars.surface, borderColor: t.vars.line }}>
                    <span className="theme-dot" style={{ background: t.accent }} />
                    <span className="theme-bar" style={{ background: t.vars["text-dim"] }} />
                    <span className="theme-bar short" style={{ background: t.vars.line }} />
                  </span>
                  <span className="theme-name" style={{ color: t.vars.text }}>
                    {t.name}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <section className="settings-block">
            <h2 className="block-title">Цвет кнопок и выделения</h2>
            {swatches("Цвет кнопок и выделения", accent, setAccent, currentTheme.accent)}
          </section>
          <section className="settings-block">
            <h2 className="block-title">Верхняя панель окна</h2>
            {swatches("Цвет верхней панели", titlebar, setTitlebar, currentTheme.vars.panel)}
          </section>
        </div>
      )}

      {tab === "catalog" && (
        <div className="content settings" role="tabpanel" aria-label="Каталог">
          <section className="settings-block">
            <p className="block-text">Сервисы, из которых вы выбираете при добавлении записи.</p>
            <div className="catalog-cats" role="radiogroup" aria-label="Категория">
              {CATEGORIES.map((c) => {
                const Icon = CATEGORY_ICON[c.id];
                return (
                  <button key={c.id} role="radio" aria-checked={category === c.id} className="catalog-cat" onClick={() => chooseCategory(c.id)}>
                    <Icon size={15} />
                    {c.label}
                    <span className="catalog-cat-count">{catalog.filter((i) => i.category === c.id).length}</span>
                  </button>
                );
              })}
            </div>
            {form && !form.item ? (
              serviceForm
            ) : (
              <button className="catalog-new" onClick={() => openForm(category)}>
                <Plus size={16} /> Добавить свой сервис
              </button>
            )}
            <div className="set-card">
              {items.length === 0 && <p className="set-empty">В этой категории пусто</p>}
              {items.map((c) => {
                const used = usage.get(c.id) ?? 0;
                if (form?.item?.id === c.id) return <div key={c.id}>{serviceForm}</div>;
                return (
                  <div key={c.id} className="catalog-line">
                    <button
                      className="catalog-icon-btn"
                      onClick={() => pickIcon(c.id)}
                      aria-label={`Сменить картинку ${c.name}`}
                      data-tip="Сменить картинку"
                    >
                      <ServiceIcon item={c} size={28} />
                      <span className="catalog-icon-edit">
                        <ImageUp size={11} />
                      </span>
                    </button>
                    <button className="catalog-line-main" onClick={() => openForm(category, c)} aria-label={`Изменить ${c.name}`}>
                      <span className="catalog-line-name">{c.name}</span>
                      {used > 0 && (
                        <span className="catalog-line-used">
                          в {used} {plural(used, ["записи", "записях", "записях"])}
                        </span>
                      )}
                    </button>
                    {c.defaultIcon && (
                      <button
                        className="icon-btn"
                        onClick={() => onUpdateItem(c.id, { icon: c.defaultIcon!, defaultIcon: undefined })}
                        aria-label={`Вернуть иконку ${c.name}`}
                        data-tip="Вернуть стандартную иконку"
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                    <button className="icon-btn" onClick={() => openForm(category, c)} aria-label={`Изменить ${c.name}`} data-tip="Изменить">
                      <Pencil size={15} />
                    </button>
                    {used > 0 ? (
                      <span
                        className="icon-btn is-disabled"
                        tabIndex={0}
                        aria-label="Нельзя удалить: сервис используется в записях"
                        data-tip="Нельзя удалить: используется в записях"
                      >
                        <Trash2 size={15} />
                      </span>
                    ) : (
                      <ConfirmButton className="icon-btn danger-hover" confirmText="Удалить?" onConfirm={() => onRemoveItem(c.id)}>
                        <Trash2 size={15} />
                      </ConfirmButton>
                    )}
                  </div>
                );
              })}
            </div>
            <input
              ref={iconFileRef}
              type="file"
              accept="image/png,image/svg+xml,image/x-icon,image/jpeg,image/webp"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                const item = catalog.find((c) => c.id === iconTarget.current);
                if (!f || !item) return;
                // новая картинка сразу открывается в форме правки — с выбором кадра
                const original = await readFileAsDataUrl(f);
                setForm({ category: item.category, item });
                setDraft({ ...draftFromItem(item), original, cropping: true });
              }}
            />
          </section>

          <section className="settings-block">
            <h2 className="block-title">Весь каталог</h2>
            <div className="set-card">
              {removedDefaults > 0 && (
                <SetRow title="Удалённые встроенные сервисы" text={`Удалено: ${removedDefaults}`}>
                  <button className="btn btn-sm" onClick={onRestoreDefaults}>
                    <Undo2 size={14} /> Вернуть
                  </button>
                </SetRow>
              )}
              <SetRow title="Перенос каталога" text="Свои сервисы и картинки одним файлом .json, без паролей">
                <button className="btn btn-sm" onClick={onExportCatalog}>
                  <Download size={14} /> Сохранить
                </button>
                <button className="btn btn-sm" onClick={() => catalogFileRef.current?.click()}>
                  <Upload size={14} /> Загрузить
                </button>
              </SetRow>
            </div>
            <input
              ref={catalogFileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  setCatalogError("");
                  onImportCatalog(parseCatalog(await f.text()));
                } catch {
                  setCatalogError("Это не файл каталога. Выберите .json, сохранённый здесь же кнопкой «Сохранить».");
                }
              }}
            />
            {catalogError && <p className="form-error">{catalogError}</p>}
          </section>
        </div>
      )}

      {tab === "data" && (
        <div className="content settings" role="tabpanel" aria-label="Данные">
          {!NATIVE && (
            <p className="block-text">
              Это браузерное превью: данные живут только до перезагрузки страницы. В приложении они сохраняются в
              зашифрованный файл.
            </p>
          )}
          {info && (
            <section className="settings-block">
              <h2 className="block-title">Хранение</h2>
              <p className="block-text">Всё сохраняется само в зашифрованный файл на этом компьютере.</p>
              <div className="set-card">
                <RecoverySettings
                  enabled={info.recovery}
                  onSet={async (password) => {
                    await onSetRecovery(password);
                    setInfo(await vaultInfo());
                  }}
                  onClear={async () => {
                    await onClearRecovery();
                    setInfo(await vaultInfo());
                  }}
                />
                <SetRow
                  title="Папка с данными"
                  text={
                    <>
                      <span className="set-path mono">{info.dir}</span>
                      {info.backups} {plural(info.backups, ["резервная копия", "резервные копии", "резервных копий"])}. При
                      смене папки всё переносится в новую.
                    </>
                  }
                >
                  <button className="btn btn-sm" onClick={() => revealVault().catch(() => {})}>
                    <FolderOpen size={14} /> Открыть
                  </button>
                  <button className="btn btn-sm" disabled={moving} onClick={() => void moveData(false)}>
                    <FolderInput size={14} /> Изменить
                  </button>
                  {info.custom && (
                    <button className="btn btn-ghost btn-sm" disabled={moving} onClick={() => void moveData(true)}>
                      <Undo2 size={14} /> Вернуть стандартную
                    </button>
                  )}
                </SetRow>
              </div>
              {moveError && <p className="form-error">{moveError}</p>}
            </section>
          )}

          <section className="settings-block">
            <h2 className="block-title">Экспорт и импорт</h2>
            <div className="set-card">
              <SetRow title="Экспорт в txt" text="Все профили одним файлом. Пароли в нём открытым текстом">
                <button className="btn btn-sm" onClick={onExport}>
                  <Download size={14} /> Экспортировать
                </button>
              </SetRow>
              <SetRow title="Импорт из txt" text="Файл, сохранённый кнопкой «Экспортировать»">
                <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
                  <Upload size={14} /> Выбрать txt
                </button>
              </SetRow>
              {NATIVE && (
                <SetRow title="Импорт из vault.dat" text="Из другой Windows, со старого диска или из резервной копии">
                  <button className="btn btn-sm" onClick={() => void openVaultFile()}>
                    <Upload size={14} /> Выбрать vault.dat
                  </button>
                </SetRow>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void readFile(f);
                e.target.value = "";
              }}
            />

            <div className="import-result" ref={importRef}>
              {importError && <p className="form-error">{importError}</p>}

              {locked && (
                <div className="import-card">
                  <p className="import-file">{locked}</p>
                  <p className="block-text">Файл создан в другой Windows. Введите его пароль восстановления, сам файл не изменится.</p>
                  <RecoveryPrompt
                    key={locked}
                    action="Открыть"
                    onCancel={() => setLocked(null)}
                    onSubmit={async (password) => showVault(await readVault(locked, password), locked)}
                  />
                </div>
              )}

              {pending && (
                <div className="import-card">
                  <p className="import-file">{pending.file}</p>
                  <p className="block-text">
                    {pending.profiles.length} {plural(pending.profiles.length, ["профиль", "профиля", "профилей"])},{" "}
                    {pending.entryCount} {plural(pending.entryCount, ["запись", "записи", "записей"])}
                    {pending.newItems.length > 0 &&
                      `, новых сервисов для каталога: ${pending.newItems.length} (${pending.newItems.map((i) => i.name).join(", ")})`}
                    . Если добавить к текущим, профили с тем же ником объединятся: одинаковые записи пропустим, а
                    отличающиеся, например другим паролем, добавим рядом.
                  </p>
                  <div className="catalog-add-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => setPending(null)}>
                      Отмена
                    </button>
                    <ConfirmButton
                      className="btn btn-sm"
                      confirmText="Заменить все профили?"
                      onConfirm={() => {
                        onImport(pending, "replace");
                        setPending(null);
                      }}
                    >
                      Заменить все
                    </ConfirmButton>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        onImport(pending, "merge");
                        setPending(null);
                      }}
                    >
                      Добавить к текущим
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

/** Строка настройки: что это — слева, действия — справа (в узком окне под текстом) */
function SetRow({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-row-text">
        <span className="set-row-title">{title}</span>
        {text && <span className="set-row-hint">{text}</span>}
      </div>
      <div className="set-row-actions">{children}</div>
    </div>
  );
}

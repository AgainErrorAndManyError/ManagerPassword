import { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, ImageUp, Monitor, Palette, PanelTop, Pencil, Plus, RotateCcw, Trash2, Undo2, Upload } from "lucide-react";
import type { CatalogItem, Category } from "../types";
import { CATEGORIES } from "../types";
import { ACCENTS, THEMES } from "../lib/themes";
import { NATIVE, revealVault, vaultInfo, type VaultInfo } from "../lib/vault";
import { parseCatalog, parseImport, type ImportResult } from "../lib/transfer";
import { plural, readFileAsDataUrl } from "../lib/profile";
import { NewServiceForm, draftFromItem, draftToItem, draftToPatch, type NewServiceDraft } from "./Editors";
import { ConfirmButton, ServiceIcon } from "./ui";

export function Settings({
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
}: {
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
}) {
  const catalogFileRef = useRef<HTMLInputElement>(null);
  const iconFileRef = useRef<HTMLInputElement>(null);
  const iconTarget = useRef<string | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const pickIcon = (id: string) => {
    iconTarget.current = id;
    iconFileRef.current?.click();
  };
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
  const currentTheme = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  const themeAccent = currentTheme.accent;

  const readFile = async (file: File) => {
    setImportError("");
    const res = parseImport(await file.text(), catalog);
    if (!res.profiles.length) {
      setPending(null);
      setImportError("В файле не нашлось профилей. Выберите txt, сохранённый кнопкой «Экспортировать в txt».");
      return;
    }
    setPending({ ...res, file: file.name });
  };

  return (
    <>
      <header className="topbar">
        <h1 className="page-title">Настройки</h1>
      </header>
      <div className="content settings">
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
          <h2 className="block-title">Цвет акцента</h2>
          <p className="block-text">Кнопки, звёздочки и выделение. Можно взять цвет темы, цвет Windows или свой.</p>
          <div className="swatches" role="radiogroup" aria-label="Цвет акцента">
            <button role="radio" aria-checked={accent === "theme"} className="swatch swatch-wide" onClick={() => setAccent("theme")}>
              <span className="swatch-dot" style={{ background: themeAccent }} />
              <Palette size={14} /> Как в теме
            </button>
            <button role="radio" aria-checked={accent === "windows"} className="swatch swatch-wide" onClick={() => setAccent("windows")}>
              <span className="swatch-dot" style={{ background: windowsAccent }} />
              <Monitor size={14} /> Как в Windows
            </button>
            {ACCENTS.map((c) => (
              <button key={c} role="radio" aria-checked={accent === c} aria-label={`Цвет ${c}`} className="swatch" onClick={() => setAccent(c)}>
                <span className="swatch-dot" style={{ background: c }} />
              </button>
            ))}
          </div>
        </section>

        <section className="settings-block">
          <h2 className="block-title">Верхняя панель окна</h2>
          <p className="block-text">Полоса с названием и кнопками «свернуть», «развернуть», «закрыть».</p>
          <div className="swatches" role="radiogroup" aria-label="Цвет верхней панели">
            <button role="radio" aria-checked={titlebar === "theme"} className="swatch swatch-wide" onClick={() => setTitlebar("theme")}>
              <span className="swatch-dot swatch-dot-ring" style={{ background: currentTheme.vars.panel }} />
              <PanelTop size={14} /> Как в теме
            </button>
            <button role="radio" aria-checked={titlebar === "windows"} className="swatch swatch-wide" onClick={() => setTitlebar("windows")}>
              <span className="swatch-dot" style={{ background: windowsAccent }} />
              <Monitor size={14} /> Как в Windows
            </button>
            {ACCENTS.map((c) => (
              <button key={c} role="radio" aria-checked={titlebar === c} aria-label={`Цвет ${c}`} className="swatch" onClick={() => setTitlebar(c)}>
                <span className="swatch-dot" style={{ background: c }} />
              </button>
            ))}
          </div>
        </section>

        <section className="settings-block">
          <h2 className="block-title">Каталог сервисов</h2>
          <p className="block-text">
            Из этого списка выбираются игры, софт, сайты и почты при добавлении записи. Любой сервис, в том числе
            встроенный, можно переименовать, поменять ему картинку (сайтам и почте — ещё и ссылку) или удалить. Удалить нельзя только тот, что
            уже используется в записях. Чтобы перенести каталог с картинками на другой компьютер, экспортируйте его и
            импортируйте там.
          </p>
          <div className="data-actions">
            <button className="btn btn-sm" onClick={onExportCatalog}>
              <Download size={14} /> Экспорт каталога
            </button>
            <button className="btn btn-sm" onClick={() => catalogFileRef.current?.click()}>
              <Upload size={14} /> Импорт каталога
            </button>
            {removedDefaults > 0 && (
              <button className="btn btn-sm btn-ghost" onClick={onRestoreDefaults}>
                <Undo2 size={14} /> Вернуть стандартные ({removedDefaults})
              </button>
            )}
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
                  setCatalogError("Это не файл каталога. Выберите .json, сохранённый кнопкой «Экспорт каталога».");
                }
              }}
            />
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
          </div>
          {catalogError && <p className="form-error">{catalogError}</p>}
          {CATEGORIES.map((cat) => {
            const items = catalog.filter((c) => c.category === cat.id);
            const formHere = form?.category === cat.id;
            return (
              <div key={cat.id} className="catalog-group">
                <div className="catalog-group-head">
                  <h3>{cat.label}</h3>
                  {!(formHere && !form?.item) && (
                    <button className="btn btn-ghost btn-sm" onClick={() => openForm(cat.id)}>
                      <Plus size={14} /> Добавить
                    </button>
                  )}
                </div>
                <div className="catalog-items">
                  {items.length === 0 && <span className="catalog-empty">Пусто — добавьте свой сервис</span>}
                  {items.map((c) => {
                    const used = usage.get(c.id) ?? 0;
                    return (
                      <span key={c.id} className={`catalog-item${form?.item?.id === c.id ? " is-editing" : ""}`}>
                        <button
                          className="catalog-icon-btn"
                          onClick={() => pickIcon(c.id)}
                          aria-label={`Сменить картинку ${c.name}`}
                          data-tip="Сменить картинку"
                        >
                          <ServiceIcon item={c} size={22} />
                          <span className="catalog-icon-edit">
                            <ImageUp size={11} />
                          </span>
                        </button>
                        <span className="catalog-item-name">{c.name}</span>
                        <span className="catalog-item-actions">
                          <button
                            className="icon-btn icon-btn-sm"
                            onClick={() => openForm(cat.id, c)}
                            aria-label={`Изменить ${c.name}`}
                            data-tip="Изменить"
                          >
                            <Pencil size={13} />
                          </button>
                          {c.defaultIcon && (
                            <button
                              className="icon-btn icon-btn-sm"
                              onClick={() => onUpdateItem(c.id, { icon: c.defaultIcon!, defaultIcon: undefined })}
                              aria-label={`Вернуть иконку ${c.name}`}
                              data-tip="Вернуть стандартную иконку"
                            >
                              <RotateCcw size={13} />
                            </button>
                          )}
                          {used > 0 ? (
                            <span
                              className="icon-btn icon-btn-sm is-disabled"
                              tabIndex={0}
                              aria-label={`Нельзя удалить: используется в ${used} ${plural(used, ["записи", "записях", "записях"])}`}
                              data-tip={`Используется в ${used} ${plural(used, ["записи", "записях", "записях"])}`}
                            >
                              <Trash2 size={13} />
                            </span>
                          ) : (
                            <ConfirmButton className="icon-btn icon-btn-sm danger-hover" confirmText="Удалить?" onConfirm={() => onRemoveItem(c.id)}>
                              <Trash2 size={13} />
                            </ConfirmButton>
                          )}
                        </span>
                      </span>
                    );
                  })}
                </div>
                {formHere && (
                  <div className="catalog-add">
                    <p className="catalog-add-title">{form.item ? `Изменить «${form.item.name}»` : `Новый сервис: ${cat.label.toLowerCase()}`}</p>
                    <NewServiceForm category={cat.id} draft={draft} setDraft={setDraft} base={form.item} />
                    {!draft.cropping && (
                    <div className="catalog-add-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>
                        Отмена
                      </button>
                      <button className="btn btn-primary btn-sm" disabled={!draft.name.trim() || draft.cropping} onClick={submitForm}>
                        {form.item ? "Сохранить" : "Добавить в каталог"}
                      </button>
                    </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <section className="settings-block">
          <h2 className="block-title">Данные</h2>
          <p className="block-text">
            {NATIVE
              ? "Всё сохраняется автоматически в зашифрованный файл. Открыть его можно только под вашей учётной записью Windows на этом компьютере. Раз в день перед первым изменением делается резервная копия, хранятся последние 14."
              : "Это браузерное превью: данные живут только до перезагрузки страницы. В приложении они сохраняются в зашифрованный файл."}{" "}
            Экспорт сохраняет всё открытым текстом — храните такой файл осторожно.
          </p>
          {info && (
            <div className="vault-path">
              <span className="vault-path-text mono" title={info.dir}>
                {info.dir}
              </span>
              <span className="vault-path-meta">
                {info.backups} {plural(info.backups, ["резервная копия", "резервные копии", "резервных копий"])}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={() => revealVault().catch(() => {})}>
                <FolderOpen size={14} /> Открыть папку
              </button>
            </div>
          )}
          <div className="data-actions">
            <button className="btn" onClick={onExport}>
              <Download size={15} /> Экспортировать в txt
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> Импортировать из txt
            </button>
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
          </div>

          {importError && <p className="form-error">{importError}</p>}

          {pending && (
            <div className="import-card">
              <p className="import-file">{pending.file}</p>
              <p className="block-text">
                {pending.profiles.length} {plural(pending.profiles.length, ["профиль", "профиля", "профилей"])},{" "}
                {pending.entryCount} {plural(pending.entryCount, ["запись", "записи", "записей"])}
                {pending.newItems.length > 0 &&
                  `, новых сервисов для каталога: ${pending.newItems.length} (${pending.newItems.map((i) => i.name).join(", ")})`}
                . Профили с тем же ником объединятся, повторяющиеся записи пропустим.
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
        </section>
      </div>
    </>
  );
}

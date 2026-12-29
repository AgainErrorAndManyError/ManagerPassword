import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AppWindow, ArrowLeft, ChevronDown, ExternalLink, Gamepad2, Globe, GripVertical, Mail, Pencil, Plus, Star, Trash2 } from "lucide-react";
import type { CatalogItem, Category, Entry, FieldKind, Profile } from "../types";

const CATEGORY_ICON: Record<Category, typeof Mail> = { games: Gamepad2, software: AppWindow, sites: Globe, mail: Mail };
/** Эти поля видны сразу, остальные — по кнопке «Ещё» */
const MAIN_FIELDS: FieldKind[] = ["login", "password"];
import { CATEGORIES } from "../types";
import { plural, profileEmails } from "../lib/profile";
import { Avatar, ConfirmButton, CopyButton, FieldRow, GoogleMark, ServiceIcon } from "./ui";
import { FLAG_KINDS, hasGoogleAuth } from "../lib/fields";
import { NATIVE } from "../lib/vault";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useSortable } from "../lib/sortable";

export function ProfilePage({
  profile,
  byId,
  onBack,
  onToggleFavorite,
  onEdit,
  onDelete,
  onAddEntry,
  onEditEntry,
  onDeleteEntry,
  onSetPrimary,
  onReorder,
  onCopy,
  newEntryId,
  focusEntryId,
}: {
  newEntryId?: string;
  /** После открытия плавно прокрутить к этой записи и подсветить её */
  focusEntryId?: string;
  profile: Profile;
  byId: Map<string, CatalogItem>;
  onBack: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddEntry: () => void;
  onEditEntry: (entryId: string) => void;
  onDeleteEntry: (entryId: string) => void;
  onSetPrimary: (entryId: string) => void;
  /** Новый порядок записей одной категории */
  onReorder: (ids: string[], animate: boolean) => void;
  onCopy: (value: string, label: string) => void;
}) {
  const { primary, others } = profileEmails(profile, byId);
  const [collapsed, setCollapsed] = useState<Category[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("svyazka.collapsed") ?? "[]");
    } catch {
      return [];
    }
  });
  const toggleGroup = (id: Category) => {
    const next = collapsed.includes(id) ? collapsed.filter((c) => c !== id) : [...collapsed, id];
    setCollapsed(next);
    try {
      localStorage.setItem("svyazka.collapsed", JSON.stringify(next));
    } catch {
      /* не запомним — не страшно */
    }
  };
  useEffect(() => {
    if (!focusEntryId) return;
    const entry = profile.entries.find((e) => e.id === focusEntryId);
    const cat = entry && byId.get(entry.serviceId)?.category;
    // свёрнутую группу раскрываем только сейчас, не запоминая — выбор пользователя остаётся прежним
    if (cat) setCollapsed((c) => c.filter((x) => x !== cat));
    // ждём, пока закончится переход между страницами и группа раскроется
    const t = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-entry-id="${focusEntryId}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("is-focus");
      void el.offsetWidth;
      el.classList.add("is-focus");
      window.setTimeout(() => el.classList.remove("is-focus"), 1800);
    }, 380);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusEntryId]);

  const groups = CATEGORIES.map((c) => ({
    ...c,
    entries: profile.entries.filter((e) => byId.get(e.serviceId)?.category === c.id),
  })).filter((g) => g.entries.length);

  return (
    <>
      <header className="topbar profile-top">
        <button className="btn btn-ghost back" onClick={onBack}>
          <ArrowLeft size={16} /> Все профили
        </button>
      </header>

      <div className="content">
        <section className="profile-head">
          <span className="vt-avatar" style={{ viewTransitionName: `av-${profile.id}` } as CSSProperties}>
            <Avatar name={profile.name} src={profile.avatar} size={72} />
          </span>
          <div className="profile-id">
            <div className="profile-name-row">
              <h1 className="profile-name">{profile.name}</h1>
              <button
                className={`star-btn${profile.favorite ? " is-on" : ""}`}
                onClick={onToggleFavorite}
                aria-pressed={profile.favorite}
                aria-label={profile.favorite ? "Убрать из избранного" : "Добавить в избранное"}
                data-tip={profile.favorite ? "Убрать из избранного" : "В избранное"}
              >
                <Star size={18} />
              </button>
            </div>
            {primary ? (
              <div className="profile-mails">
                <span className="mail-pill is-primary">
                  <Star size={12} className="mail-star" aria-label="Основная" />
                  <span className="mono">{primary}</span>
                  <CopyButton onClick={() => onCopy(primary, "Почта")} />
                </span>
                {others.map((m) => (
                  <span key={m} className="mail-pill">
                    <span className="mono">{m}</span>
                    <CopyButton onClick={() => onCopy(m, "Почта")} />
                  </span>
                ))}
              </div>
            ) : (
              <p className="profile-nomail">Почта отсутствует</p>
            )}
          </div>
          <div className="profile-actions">
            <button className="btn btn-primary" onClick={onAddEntry}>
              <Plus size={16} /> Добавить запись
            </button>
            <button className="btn" onClick={onEdit}>
              <Pencil size={15} /> Изменить
            </button>
            <ConfirmButton className="btn btn-ghost danger-hover" confirmText="Удалить профиль?" onConfirm={onDelete}>
              <Trash2 size={15} /> Удалить
            </ConfirmButton>
          </div>
        </section>

        {groups.length === 0 ? (
          <div className="empty">
            <p className="empty-title">В профиле пока нет записей</p>
            <p className="empty-text">Добавьте игру, софт, сайт или почту — логин и пароль будут под рукой.</p>
            <button className="btn btn-primary" onClick={onAddEntry}>
              <Plus size={16} /> Добавить запись
            </button>
          </div>
        ) : (
          groups.map((g) => {
            const Icon = CATEGORY_ICON[g.id];
            const open = !collapsed.includes(g.id);
            return (
              <section key={g.id} className={`group${open ? "" : " is-collapsed"}`}>
                <button className="group-head" aria-expanded={open} onClick={() => toggleGroup(g.id)}>
                  <span className="group-icon">
                    <Icon size={16} />
                  </span>
                  <h2 className="group-title">{g.label}</h2>
                  <span className="group-count">{g.entries.length}</span>
                  <ChevronDown size={18} className="group-chevron" aria-hidden />
                </button>
                <div className="collapse">
                  <div className="collapse-inner">
                    <EntryList
                      entries={g.entries}
                      onReorder={onReorder}
                      render={(e, sortable) => (
                        <EntryBlock
                          key={e.id}
                          sortable={sortable}
                          isNew={e.id === newEntryId}
                          entry={e}
                          service={byId.get(e.serviceId)}
                          isMail={g.id === "mail"}
                          isPrimary={g.id === "mail" && isPrimaryMail(profile, e, byId)}
                          onEdit={() => onEditEntry(e.id)}
                          onDelete={() => onDeleteEntry(e.id)}
                          onSetPrimary={() => onSetPrimary(e.id)}
                          onCopy={onCopy}
                        />
                      )}
                    />
                  </div>
                </div>
              </section>
            );
          })
        )}
      </div>
    </>
  );
}

type Sortable = ReturnType<typeof useSortable>;

/** Записи одной категории; порядок меняется перетаскиванием за ручку и сохраняется в профиле */
function EntryList({
  entries,
  onReorder,
  render,
}: {
  entries: Entry[];
  onReorder: (ids: string[], animate: boolean) => void;
  render: (e: Entry, sortable: Sortable | null) => ReactNode;
}) {
  const sortable = useSortable(
    entries.map((e) => e.id),
    onReorder,
  );
  return (
    <div className={`entry-list${sortable.dragging ? " is-sorting" : ""}`}>
      {entries.map((e) => render(e, entries.length > 1 ? sortable : null))}
    </div>
  );
}

function isPrimaryMail(p: Profile, e: Entry, byId: Map<string, CatalogItem>) {
  const mails = p.entries.filter((x) => byId.get(x.serviceId)?.category === "mail");
  const marked = mails.find((m) => m.primary);
  return (marked ?? mails[0])?.id === e.id;
}

function EntryBlock({
  sortable,
  isNew,
  entry,
  service,
  isMail,
  isPrimary,
  onEdit,
  onDelete,
  onSetPrimary,
  onCopy,
}: {
  sortable: Sortable | null;
  isNew: boolean;
  entry: Entry;
  service?: CatalogItem;
  isMail: boolean;
  isPrimary: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSetPrimary: () => void;
  onCopy: (value: string, label: string) => void;
}) {
  const [showExtra, setShowExtra] = useState(false);
  const google = hasGoogleAuth(entry.fields);
  const visible = entry.fields.filter((f) => !FLAG_KINDS.includes(f.kind));
  const hasMain = visible.some((f) => MAIN_FIELDS.includes(f.kind));
  // при входе через Google своих логина и пароля обычно нет — пустые строки не показываем
  const rows = google ? visible.filter((f) => !MAIN_FIELDS.includes(f.kind) || f.value.trim()) : visible;
  const main = hasMain ? rows.filter((f) => MAIN_FIELDS.includes(f.kind)) : rows;
  const extra = hasMain ? rows.filter((f) => !MAIN_FIELDS.includes(f.kind)) : [];
  const item = sortable?.itemProps(entry.id);
  return (
    <div
      ref={item?.ref}
      data-entry-id={entry.id}
      className={`entry${isNew ? " is-new" : ""}${item?.className ?? ""}`}
      style={{ viewTransitionName: `entry-${entry.id}`, ...item?.style } as CSSProperties}
    >
      <div className="entry-head">
        <ServiceIcon item={service} size={30} />
        <div className="entry-title">
          <span className="entry-name-row">
            <span className="entry-name">{service?.name ?? "Неизвестный сервис"}</span>
            {isMail && isPrimary && <span className="tag tag-accent">Основная</span>}
            {google && (
              <span className="google-tag" data-tip="Вход в аккаунт через Google">
                <GoogleMark size={11} /> Google
              </span>
            )}
          </span>
          {service?.url && (service.category === "sites" || service.category === "mail") && (
            <a
              className="entry-url"
              href={service.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                // в приложении ссылка открывается в браузере по умолчанию
                if (!NATIVE) return;
                e.preventDefault();
                openUrl(service.url!).catch(() => {});
              }}
            >
              <span className="entry-url-text">{service.url.replace(/^https?:\/\//, "")}</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>
        <div className="entry-actions">
          {sortable && (
            <button
              className="icon-btn drag-handle"
              {...sortable.handleProps(entry.id)}
              aria-label="Поменять порядок: перетащите или нажмите стрелки вверх и вниз"
              data-tip={sortable.dragging ? undefined : "Перетащите, чтобы поменять порядок"}
            >
              <GripVertical size={15} />
            </button>
          )}
          {isMail && (
            <button
              className={`icon-btn primary-star${isPrimary ? " is-on" : ""}`}
              onClick={isPrimary ? undefined : onSetPrimary}
              aria-pressed={isPrimary}
              aria-label={isPrimary ? "Основная почта профиля" : "Сделать основной почтой"}
              data-tip={isPrimary ? "Основная почта профиля" : "Сделать основной"}
            >
              <Star size={15} />
            </button>
          )}
          <button className="icon-btn" onClick={onEdit} aria-label="Изменить запись" data-tip="Изменить">
            <Pencil size={15} />
          </button>
          <ConfirmButton className="icon-btn danger-hover" confirmText="Удалить?" onConfirm={onDelete}>
            <Trash2 size={15} />
          </ConfirmButton>
        </div>
      </div>
      {main.length > 0 && (
        <div className="fields">
          {main.map((f) => (
            <FieldRow key={f.id} field={f} onCopy={onCopy} />
          ))}
        </div>
      )}
      {extra.length > 0 && (
        <>
          <div className={`collapse${showExtra ? "" : " is-closed"}`}>
            <div className="collapse-inner">
              <div className="fields fields-extra">
                {extra.map((f) => (
                  <FieldRow key={f.id} field={f} onCopy={onCopy} />
                ))}
              </div>
            </div>
          </div>
          <button className="more-fields" aria-expanded={showExtra} onClick={() => setShowExtra((v) => !v)}>
            <ChevronDown size={14} className="more-chevron" />
            {showExtra ? "Скрыть" : `Ещё ${extra.length} ${plural(extra.length, ["поле", "поля", "полей"])}`}
          </button>
        </>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Search, SlidersHorizontal, Upload, X } from "lucide-react";
import type { CatalogItem, Category, Profile } from "../types";
import { CATEGORIES, CATEGORY_LABEL } from "../types";
import { matches, profileHaystack } from "../lib/search";
import { plural } from "../lib/profile";
import { ProfileCard } from "./ProfileCard";
import { ServiceIcon } from "./ui";

export type Section = "all" | "fav" | Category;
export type SortMode = "name" | "name-desc" | "count" | "recent";

export const SECTION_TITLE: Record<Section, string> = {
  all: "Все профили",
  fav: "Избранные",
  ...CATEGORY_LABEL,
};

const SORTS: { id: SortMode; label: string }[] = [
  { id: "name", label: "По нику, А–Я" },
  { id: "name-desc", label: "По нику, Я–А" },
  { id: "count", label: "Больше записей" },
  { id: "recent", label: "Недавно добавленные" },
];

export interface HomeFilters {
  services: string[];
  sort: SortMode;
  favFirst: boolean;
}

export function Home({
  profiles,
  catalog,
  byId,
  section,
  query,
  setQuery,
  filters,
  setFilters,
  onOpen,
  onToggleFavorite,
  onAddProfile,
  onOpenImport,
}: {
  profiles: Profile[];
  catalog: CatalogItem[];
  byId: Map<string, CatalogItem>;
  section: Section;
  query: string;
  setQuery: (q: string) => void;
  filters: HomeFilters;
  setFilters: (f: HomeFilters) => void;
  /** entryId — сразу прокрутить профиль к этой записи */
  onOpen: (id: string, entryId?: string) => void;
  onToggleFavorite: (id: string) => void;
  onAddProfile: () => void;
  onOpenImport: () => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const { services, sort, favFirst } = filters;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.ctrlKey && (k === "f" || k === "а")) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sectionCategory = section !== "all" && section !== "fav" ? section : null;

  const inSection = useMemo(
    () =>
      profiles.filter((p) => {
        if (section === "fav") return p.favorite;
        if (!sectionCategory) return true;
        return p.entries.some((e) => byId.get(e.serviceId)?.category === sectionCategory);
      }),
    [profiles, section, sectionCategory, byId],
  );

  /** Сервисы, которые реально есть у профилей раздела, с количеством профилей */
  const available = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of inSection) {
      for (const id of new Set(p.entries.map((e) => e.serviceId))) {
        const svc = byId.get(id);
        if (!svc || (sectionCategory && svc.category !== sectionCategory)) continue;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return catalog.filter((c) => counts.has(c.id)).map((item) => ({ item, count: counts.get(item.id)! }));
  }, [inSection, catalog, byId, sectionCategory]);

  const visible = useMemo(() => {
    const list = inSection
      .filter((p) => !services.length || p.entries.some((e) => services.includes(e.serviceId)))
      .filter((p) => matches(query, profileHaystack(p, byId)));
    const cmp: Record<SortMode, (a: Profile, b: Profile) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, "ru"),
      "name-desc": (a, b) => b.name.localeCompare(a.name, "ru"),
      count: (a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name, "ru"),
      recent: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
    };
    return list.sort((a, b) => (favFirst ? Number(b.favorite) - Number(a.favorite) : 0) || cmp[sort](a, b));
  }, [inSection, services, query, byId, sort, favFirst]);

  const filtering = !!query.trim() || services.length > 0;
  const grouped = section === "all" && !filtering && favFirst;
  const favs = visible.filter((p) => p.favorite);
  const rest = visible.filter((p) => !p.favorite);
  const changed = services.length + (sort !== "name" ? 1 : 0) + (favFirst ? 0 : 1);

  const toggleService = (id: string) =>
    setFilters({ ...filters, services: services.includes(id) ? services.filter((s) => s !== id) : [...services, id] });
  const reset = () => {
    setQuery("");
    setFilters({ ...filters, services: [] });
  };

  const card = (p: Profile) => (
    <ProfileCard
      key={p.id}
      profile={p}
      byId={byId}
      onOpen={(entryId) => onOpen(p.id, entryId)}
      onToggleFavorite={() => onToggleFavorite(p.id)}
    />
  );

  return (
    <>
      <header className="topbar">
        <h1 className="sr-only">{SECTION_TITLE[section]}</h1>
        <div className="topbar-row">
          <label className="search">
            <Search size={16} className="search-icon" aria-hidden />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              placeholder="Ник, почта, сервис или логин"
              spellCheck={false}
              aria-label="Поиск"
            />
            {query ? (
              <button className="icon-btn search-clear" onClick={() => setQuery("")} aria-label="Очистить поиск">
                <X size={14} />
              </button>
            ) : (
              <kbd className="search-kbd">Ctrl F</kbd>
            )}
          </label>

          <div className="filter-anchor">
            <button
              className={`btn filter-btn${panelOpen ? " is-open" : ""}`}
              onClick={() => setPanelOpen((o) => !o)}
              aria-expanded={panelOpen}
              aria-label="Фильтр и сортировка"
              data-tip="Фильтр и сортировка"
            >
              <SlidersHorizontal size={16} />
              {changed > 0 && <span className="filter-badge">{changed}</span>}
            </button>
            {panelOpen && (
              <FilterPanel
                available={available}
                filters={filters}
                setFilters={setFilters}
                toggleService={toggleService}
                onClose={() => setPanelOpen(false)}
              />
            )}
          </div>

          <button className="btn btn-primary btn-add" onClick={onAddProfile} aria-label="Добавить профиль">
            <Plus size={16} /> <span className="btn-text">Добавить профиль</span>
          </button>
        </div>

        {services.length > 0 && (
          <div className="active-filters">
            {services.map((id) => {
              const item = byId.get(id);
              if (!item) return null;
              return (
                <button key={id} className="chip is-active" onClick={() => toggleService(id)} aria-label={`Убрать фильтр ${item.name}`}>
                  <ServiceIcon item={item} size={20} />
                  {item.name}
                  <X size={13} className="chip-x" />
                </button>
              );
            })}
            <button className="link-btn" onClick={() => setFilters({ ...filters, services: [] })}>
              Сбросить
            </button>
          </div>
        )}
      </header>

      <div className="content">
        {profiles.length === 0 ? (
          <div className="empty">
            <p className="empty-title">Профилей пока нет</p>
            <p className="empty-text">Профиль — это человек или почтовый аккаунт. Внутри него хранятся игры, софт, сайты и почты.</p>
            <div className="empty-actions">
              <button className="btn btn-primary" onClick={onAddProfile}>
                <Plus size={16} /> Добавить первый профиль
              </button>
              <button className="btn" onClick={onOpenImport}>
                <Upload size={15} /> Импортировать из txt
              </button>
            </div>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty">
            <p className="empty-title">Ничего не нашлось</p>
            <p className="empty-text">
              {query.trim() ? `По запросу «${query.trim()}» нет совпадений.` : "В этом разделе нет подходящих профилей."}
            </p>
            <button className="btn" onClick={reset}>
              Сбросить фильтры
            </button>
          </div>
        ) : grouped && favs.length && rest.length ? (
          <>
            <h2 className="section-title">Избранные</h2>
            <div className="grid">{favs.map(card)}</div>
            <h2 className="section-title">Остальные</h2>
            <div className="grid">{rest.map(card)}</div>
          </>
        ) : (
          <>
            <h2 className="section-title">
              {filtering
                ? `Найдено ${visible.length} ${plural(visible.length, ["профиль", "профиля", "профилей"])}`
                : SECTION_TITLE[section]}
            </h2>
            <div className="grid">{visible.map(card)}</div>
          </>
        )}
      </div>
    </>
  );
}

function FilterPanel({
  available,
  filters,
  setFilters,
  toggleService,
  onClose,
}: {
  available: { item: CatalogItem; count: number }[];
  filters: HomeFilters;
  setFilters: (f: HomeFilters) => void;
  toggleService: (id: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    const down = (e: MouseEvent) => {
      const anchor = ref.current?.parentElement;
      if (anchor && !anchor.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  const list = available.filter(({ item }) => matches(q, item.name));

  return (
    <div ref={ref} className="filter-panel" role="dialog" aria-label="Фильтр и сортировка">
      <section className="fp-section">
        <h3 className="fp-title">Сортировка</h3>
        <div className="fp-options" role="radiogroup">
          {SORTS.map((s) => (
            <button
              key={s.id}
              role="radio"
              aria-checked={filters.sort === s.id}
              className="fp-option"
              onClick={() => setFilters({ ...filters, sort: s.id })}
            >
              <span className="fp-radio" />
              {s.label}
            </button>
          ))}
        </div>
        <button
          role="switch"
          aria-checked={filters.favFirst}
          className="fp-switch-row"
          onClick={() => setFilters({ ...filters, favFirst: !filters.favFirst })}
        >
          Избранные сверху
          <span className="switch" />
        </button>
      </section>

      <section className="fp-section">
        <div className="fp-title-row">
          <h3 className="fp-title">Сервисы</h3>
          {filters.services.length > 0 && (
            <button className="link-btn" onClick={() => setFilters({ ...filters, services: [] })}>
              Сбросить
            </button>
          )}
        </div>
        {available.length > 6 && (
          <label className="search search-sm">
            <Search size={14} className="search-icon" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти сервис" spellCheck={false} autoFocus />
          </label>
        )}
        <div className="fp-services">
          {CATEGORIES.map((cat) => {
            const items = list.filter(({ item }) => item.category === cat.id);
            if (!items.length) return null;
            return (
              <div key={cat.id} className="fp-group">
                <span className="fp-group-label">{cat.label}</span>
                {items.map(({ item, count }) => {
                  const on = filters.services.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      role="checkbox"
                      aria-checked={on}
                      className="fp-service"
                      onClick={() => toggleService(item.id)}
                    >
                      <ServiceIcon item={item} size={24} />
                      <span className="fp-service-name">{item.name}</span>
                      <span className="fp-count">{count}</span>
                      <span className="fp-check">{on && <Check size={13} />}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
          {list.length === 0 && <p className="fp-empty">Нет сервисов по запросу «{q}»</p>}
        </div>
      </section>
    </div>
  );
}

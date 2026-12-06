import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Camera, Crop, Plus, Search, X, ZoomIn, ZoomOut } from "lucide-react";
import { GoogleMark } from "./ui";
import type { CatalogItem, Category, Entry, Field, FieldKind, Profile } from "../types";
import { CATEGORIES } from "../types";
import { FIELD_DEFS, GENDERS, defaultFields, extraKinds, makeField, uid } from "../lib/fields";
import { matches } from "../lib/search";
import { readFileAsDataUrl } from "../lib/profile";
import { Avatar, ServiceIcon, TextField } from "./ui";

/** Закрытие панели анимируется: App держит её смонтированной, пока идёт анимация ухода */
export const DrawerClosing = createContext(false);

export function Drawer({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const closing = useContext(DrawerClosing);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className={`drawer-layer${closing ? " is-closing" : ""}`}>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header className="drawer-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        <footer className="drawer-foot">{footer}</footer>
      </aside>
    </div>
  );
}

/* ---------- Профиль ---------- */

export function ProfileEditor({
  initial,
  onSave,
  onClose,
}: {
  initial?: Profile;
  onSave: (data: { name: string; avatar?: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [avatar, setAvatar] = useState<string | undefined>(initial?.avatar);
  const [source, setSource] = useState<string>(); // исходное фото — чтобы можно было перекадрировать
  const [cropping, setCropping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const valid = name.trim().length > 0 && !cropping;
  const submit = () => valid && onSave({ name: name.trim(), avatar });

  return (
    <Drawer
      title={initial ? "Изменить профиль" : "Новый профиль"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button className="btn btn-primary" disabled={!valid} onClick={submit}>
            {initial ? "Сохранить" : "Создать профиль"}
          </button>
        </>
      }
    >
      {cropping && source ? (
        <ImageCropper
          src={source}
          onCancel={() => setCropping(false)}
          onApply={(url) => {
            setAvatar(url);
            setCropping(false);
          }}
        />
      ) : (
        <div className="avatar-pick">
          <button className="avatar-btn" onClick={() => fileRef.current?.click()} aria-label="Выбрать аватарку">
            <Avatar name={name || "?"} src={avatar} size={88} />
            <span className="avatar-cam">
              <Camera size={16} />
            </span>
          </button>
          <div className="avatar-side">
            <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
              {avatar ? "Заменить фото" : "Выбрать фото"}
            </button>
            {source && (
              <button className="btn btn-ghost btn-sm" onClick={() => setCropping(true)}>
                <Crop size={14} /> Изменить кадр
              </button>
            )}
            {avatar && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setAvatar(undefined);
                  setSource(undefined);
                }}
              >
                Убрать фото
              </button>
            )}
          </div>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            setSource(await readFileAsDataUrl(f));
            setCropping(true);
          }
          e.target.value = "";
        }}
      />

      <TextField label="Ник" value={name} onChange={setName} autoFocus onEnter={submit} />
    </Drawer>
  );
}

/* ---------- Кадрирование картинки (аватар, иконка сервиса) ---------- */

const CROP = 248; // размер окна кадрирования, px

/**
 * shape: круг для аватарки, скруглённый квадрат для иконки.
 * fit: cover — картинка всегда заполняет кадр; contain — при минимальном масштабе видна целиком
 * (для логотипов: пустое место останется прозрачным).
 */
function ImageCropper({
  src,
  onApply,
  onCancel,
  shape = "circle",
  fit = "cover",
  out = 320,
}: {
  src: string;
  onApply: (url: string) => void;
  onCancel: () => void;
  shape?: "circle" | "square";
  fit?: "cover" | "contain";
  out?: number;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const maxZoom = fit === "contain" ? 8 : 4;

  const baseOf = (i: HTMLImageElement) => {
    const sx = CROP / i.naturalWidth;
    const sy = CROP / i.naturalHeight;
    return fit === "contain" ? Math.min(sx, sy) : Math.max(sx, sy);
  };

  useEffect(() => {
    const i = new Image();
    i.onload = () => {
      const s = baseOf(i);
      setImg(i);
      setZoom(1);
      setPos({ x: (CROP - i.naturalWidth * s) / 2, y: (CROP - i.naturalHeight * s) / 2 });
    };
    i.src = src;
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = img ? baseOf(img) : 1;
  const size = (z: number) => (img ? { w: img.naturalWidth * base * z, h: img.naturalHeight * base * z } : { w: CROP, h: CROP });
  const { w, h } = size(zoom);
  // Картинка больше кадра — не даём уехать краю внутрь; меньше кадра — не даём выйти за кадр
  const clampAxis = (v: number, len: number) => Math.min(Math.max(v, Math.min(0, CROP - len)), Math.max(0, CROP - len));
  const clamp = (x: number, y: number, W = w, H = h) => ({ x: clampAxis(x, W), y: clampAxis(y, H) });

  const zoomTo = (z: number) => {
    const nz = Math.min(maxZoom, Math.max(1, z));
    const n = size(nz);
    const c = CROP / 2;
    setPos((p) => clamp(c - (c - p.x) * (n.w / w), c - (c - p.y) * (n.h / h), n.w, n.h));
    setZoom(nz);
  };

  // колесо мыши — масштаб (нативный слушатель, чтобы не прокручивать панель)
  const zoomRef = useRef(zoomTo);
  zoomRef.current = zoomTo;
  const zoomVal = useRef(zoom);
  zoomVal.current = zoom;
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current(zoomVal.current * (1 - e.deltaY * 0.0015));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [img]);

  const apply = () => {
    if (!img) return;
    const c = document.createElement("canvas");
    c.width = c.height = out;
    const r = out / CROP;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, pos.x * r, pos.y * r, w * r, h * r);
    // у иконок сохраняем прозрачность, аватарки сжимаем сильнее
    onApply(shape === "square" ? c.toDataURL("image/png") : c.toDataURL("image/webp", 0.92));
  };

  return (
    <div className="cropper-wrap">
      <div
        ref={frame}
        className={`cropper cropper-${shape}`}
        style={{ width: CROP, height: CROP }}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture(e.pointerId);
          drag.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setPos(clamp(d.x + e.clientX - d.px, d.y + e.clientY - d.py));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {img && (
          <img
            src={src}
            alt=""
            draggable={false}
            style={{ width: w, height: h, transform: `translate(${pos.x}px, ${pos.y}px)` }}
          />
        )}
        <div className="crop-mask" aria-hidden />
      </div>
      <p className="hint">Перетащите фото, колесо мыши или ползунок — масштаб</p>
      <div className="crop-zoom">
        <ZoomOut size={16} aria-hidden />
        <input
          type="range"
          min={1}
          max={maxZoom}
          step={0.01}
          value={zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
          aria-label="Масштаб"
        />
        <ZoomIn size={16} aria-hidden />
      </div>
      <div className="crop-actions">
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Отмена
        </button>
        <button className="btn btn-primary btn-sm" onClick={apply} disabled={!img}>
          Применить
        </button>
      </div>
    </div>
  );
}

/* ---------- Пункт каталога: создание и правка ---------- */

export interface NewServiceDraft {
  name: string;
  url: string;
  /** Новая картинка (data URL, уже обрезанная), если пользователь её выбрал */
  icon?: string;
  /** Исходная картинка — чтобы можно было перекадрировать */
  original?: string;
  /** Сейчас открыто кадрирование */
  cropping?: boolean;
}

/** Ссылка нужна только сайтам и почте; у игр и софта её нет */
export const HAS_URL: Record<Category, boolean> = { games: false, software: false, sites: true, mail: true };
const URL_LABEL: Partial<Record<Category, string>> = { sites: "Ссылка", mail: "Ссылка на почтовый ящик" };

export function draftFromItem(item: CatalogItem): NewServiceDraft {
  return { name: item.name, url: item.url ?? "" };
}

export function normalizeUrl(raw: string): string | undefined {
  // только веб-адреса: путь к файлу на диске ссылкой не считаем
  if (/^[a-z]:[\\/]|^\\\\|^file:/i.test(raw.trim())) return undefined;
  const url = raw.trim();
  return url ? (/^https?:\/\//i.test(url) ? url : `https://${url}`) : undefined;
}

export function NewServiceForm({
  category,
  draft,
  setDraft,
  base,
}: {
  category: Category;
  draft: NewServiceDraft;
  setDraft: (d: NewServiceDraft) => void;
  /** Редактируемый сервис — чтобы показать его текущую иконку */
  base?: CatalogItem;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  if (draft.cropping && draft.original) {
    return (
      <ImageCropper
        src={draft.original}
        shape="square"
        fit="contain"
        out={256}
        onCancel={() => setDraft({ ...draft, cropping: false, original: draft.icon ? draft.original : undefined })}
        onApply={(url) => setDraft({ ...draft, icon: url, cropping: false })}
      />
    );
  }
  const preview: CatalogItem = draft.icon
    ? { id: "preview", category, name: draft.name || "?", icon: { kind: "image", src: draft.icon } }
    : base
      ? { ...base, name: draft.name || base.name }
      : { id: "preview", category, name: draft.name || "?", icon: { kind: "mono" }, color: "#9BA1A9" };
  return (
    <div className="new-service">
      <button className="icon-pick" onClick={() => fileRef.current?.click()} aria-label="Выбрать иконку" data-tip="Выбрать картинку">
        <ServiceIcon item={preview} size={44} />
        <span className="icon-pick-badge">
          <Camera size={11} />
        </span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/svg+xml,image/x-icon,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setDraft({ ...draft, original: await readFileAsDataUrl(f), cropping: true });
          e.target.value = "";
        }}
      />
      <div className="new-service-fields">
        <TextField label="Название" value={draft.name} autoFocus onChange={(v) => setDraft({ ...draft, name: v })} />
        {HAS_URL[category] && (
          <TextField
            label={`${URL_LABEL[category]} (необязательно)`}
            value={draft.url}
            mono
            onChange={(v) => setDraft({ ...draft, url: v })}
          />
        )}
        {draft.original && (
          <button className="link-btn crop-again" onClick={() => setDraft({ ...draft, cropping: true })}>
            <Crop size={13} /> Изменить кадр картинки
          </button>
        )}
      </div>
    </div>
  );
}

export function draftToItem(category: Category, d: NewServiceDraft): CatalogItem {
  return {
    id: uid(),
    category,
    name: d.name.trim(),
    icon: d.icon ? { kind: "image", src: d.icon } : { kind: "mono" },
    color: "#9BA1A9",
    url: HAS_URL[category] ? normalizeUrl(d.url) : undefined,
    custom: true,
  };
}

/** Изменения существующего сервиса по черновику */
export function draftToPatch(item: CatalogItem, d: NewServiceDraft): Partial<CatalogItem> {
  const patch: Partial<CatalogItem> = { name: d.name.trim(), url: HAS_URL[item.category] ? normalizeUrl(d.url) : undefined };
  if (d.icon) {
    patch.icon = { kind: "image", src: d.icon };
    if (!item.custom) patch.defaultIcon = item.defaultIcon ?? item.icon;
  }
  return patch;
}

/* ---------- Запись ---------- */

export function EntryEditor({
  catalog,
  initial,
  onSave,
  onClose,
}: {
  catalog: CatalogItem[];
  initial?: Entry;
  onSave: (entry: Entry, newItem?: CatalogItem) => void;
  onClose: () => void;
}) {
  const initialSvc = initial ? catalog.find((c) => c.id === initial.serviceId) : undefined;
  const [category, setCategory] = useState<Category>(initialSvc?.category ?? "games");
  const [serviceId, setServiceId] = useState<string | null>(initial?.serviceId ?? null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<NewServiceDraft>({ name: "", url: "" });
  const [fields, setFields] = useState<Field[]>(initial?.fields.map((f) => ({ ...f })) ?? defaultFields("games"));
  const [q, setQ] = useState("");

  const items = useMemo(
    () => catalog.filter((c) => c.category === category && matches(q, c.name)),
    [catalog, category, q],
  );

  const pickCategory = (c: Category) => {
    setCategory(c);
    setServiceId(null);
    setCreating(false);
    setQ("");
    setFields(defaultFields(c));
  };

  const hasService = creating ? draft.name.trim().length > 0 && !draft.cropping : !!serviceId;
  const used = new Set(fields.map((f) => f.kind));
  const extras = extraKinds(category).filter((k) => !used.has(k));

  const update = (id: string, patch: Partial<Field>) => setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const remove = (id: string) => setFields((fs) => fs.filter((f) => f.id !== id));
  const add = (kind: FieldKind) =>
    setFields((fs) => [...fs, makeField(kind, kind === "googleAuth" ? "да" : "", kind === "custom" ? "" : undefined)]);

  const save = () => {
    if (!hasService) return;
    const cleaned = fields.filter((f) =>
      f.kind === "custom" ? f.label.trim() || f.value.trim() : f.kind === "googleAuth" ? !!f.value : true,
    );
    if (creating) {
      const item = draftToItem(category, draft);
      onSave({ id: initial?.id ?? uid(), serviceId: item.id, fields: cleaned, primary: initial?.primary }, item);
    } else {
      onSave({ id: initial?.id ?? uid(), serviceId: serviceId!, fields: cleaned, primary: initial?.primary });
    }
  };

  return (
    <Drawer
      title={initial ? "Изменить запись" : "Новая запись"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button className="btn btn-primary" disabled={!hasService} onClick={save}>
            {initial ? "Сохранить" : "Добавить запись"}
          </button>
        </>
      }
    >
      {!initial && (
        <div className="segmented" role="radiogroup" aria-label="Что добавляем">
          {CATEGORIES.map((c) => (
            <button key={c.id} role="radio" aria-checked={category === c.id} onClick={() => pickCategory(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      )}

      {initial && initialSvc ? (
        <div className="picked-service">
          <ServiceIcon item={initialSvc} size={36} />
          <span className="entry-name">{initialSvc.name}</span>
        </div>
      ) : (
        <div className="form-block">
          <div className="form-label-row">
            <span className="form-label">Сервис</span>
          </div>
          {!creating && (
            <label className="search search-sm">
              <Search size={14} className="search-icon" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти в каталоге" spellCheck={false} />
            </label>
          )}
          {creating ? (
            <>
              <NewServiceForm category={category} draft={draft} setDraft={setDraft} />
              <button className="btn btn-ghost btn-sm" onClick={() => setCreating(false)}>
                Выбрать из каталога
              </button>
            </>
          ) : (
            <div className="service-grid">
              {items.map((it) => (
                <button key={it.id} className="service-tile" aria-pressed={serviceId === it.id} onClick={() => setServiceId(it.id)}>
                  <ServiceIcon item={it} size={30} />
                  <span>{it.name}</span>
                </button>
              ))}
              <button className="service-tile is-new" onClick={() => setCreating(true)}>
                <span className="svc svc-new">
                  <Plus size={16} />
                </span>
                <span>Новый</span>
              </button>
            </div>
          )}
        </div>
      )}

      {hasService && (
        <div className="form-block">
          <span className="form-label">Поля</span>
          <div className="field-editors">
            {fields.map((f) => (
              <FieldEditor key={f.id} field={f} onChange={(p) => update(f.id, p)} onRemove={() => remove(f.id)} />
            ))}
          </div>
          <div className="add-fields">
            {extras.map((k) => (
              <button key={k} className="chip chip-add" onClick={() => add(k)}>
                <Plus size={13} /> {FIELD_DEFS[k].label}
              </button>
            ))}
            <button className="chip chip-add" onClick={() => add("custom")}>
              <Plus size={13} /> Своё поле
            </button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function FieldEditor({ field, onChange, onRemove }: { field: Field; onChange: (p: Partial<Field>) => void; onRemove: () => void }) {
  const def = FIELD_DEFS[field.kind];
  const removeBtn = (
    <button className="icon-btn" onClick={onRemove} aria-label={`Убрать поле ${field.label || "без названия"}`} data-tip="Убрать поле">
      <X size={15} />
    </button>
  );

  if (def.input === "check") {
    const on = !!field.value;
    return (
      <div className="field-editor">
        <button className="check-row" role="switch" aria-checked={on} onClick={() => onChange({ value: on ? "" : "да" })}>
          <span className="check-row-label">
            {field.kind === "googleAuth" && <GoogleMark size={15} />}
            {field.label}
          </span>
          <span className="switch" />
        </button>
        {removeBtn}
      </div>
    );
  }

  if (field.kind === "custom") {
    return (
      <div className="field-editor custom">
        <TextField label="Название поля" value={field.label} onChange={(v) => onChange({ label: v })} />
        <TextField label="Значение" value={field.value} onChange={(v) => onChange({ value: v })} />
        {removeBtn}
      </div>
    );
  }

  return (
    <div className="field-editor">
      {def.input === "gender" ? (
        <TextField label={field.label} value={field.value} options={GENDERS} emptyOption="Не выбран" onChange={(v) => onChange({ value: v })} />
      ) : (
        <TextField
          label={field.label}
          value={field.value}
          mono={def.mono}
          type={def.input === "password" ? "text" : def.input}
          onChange={(v) => onChange({ value: v })}
        />
      )}
      {removeBtn}
    </div>
  );
}

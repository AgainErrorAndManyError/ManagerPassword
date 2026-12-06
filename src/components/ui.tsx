import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, Copy, Eye, EyeOff, Network, Shield } from "lucide-react";
import { BRANDS } from "../data/catalog";
import { DRAWINGS } from "../data/drawings";
import type { CatalogItem, Field } from "../types";
import { hexLuminance, hueOf, initials } from "../lib/profile";
import { FIELD_DEFS, displayValue, isSecret } from "../lib/fields";

const GLYPHS = { shield: Shield, network: Network };

export function ServiceIcon({ item, size = 28 }: { item?: CatalogItem; size?: number }) {
  if (!item) return <span className="svc" style={{ width: size, height: size }} />;
  const brand = item.icon.kind === "brand" ? BRANDS[item.icon.key] : undefined;
  const color = item.color ?? (brand ? `#${brand.hex}` : "#9BA1A9");
  // Тёмные бренды (GitHub, Cursor) рисуем светлым — иначе не видно на графите
  const fg = hexLuminance(color) < 0.05 ? "var(--text)" : color;
  const style = { width: size, height: size, "--svc": color, "--svc-fg": fg } as CSSProperties;
  const glyph = Math.round(size * 0.58);

  let inner: ReactNode;
  switch (item.icon.kind) {
    case "brand":
      inner = brand ? (
        <svg viewBox="0 0 24 24" width={glyph} height={glyph} fill="currentColor" aria-hidden>
          <path d={brand.path} />
        </svg>
      ) : null;
      break;
    case "glyph": {
      const G = GLYPHS[item.icon.name];
      inner = <G size={glyph} strokeWidth={2} aria-hidden />;
      break;
    }
    case "draw":
      inner = (
        <svg viewBox="0 0 24 24" width={glyph} height={glyph} aria-hidden>
          {DRAWINGS[item.icon.key]}
        </svg>
      );
      break;
    case "image":
      return <img className="svc svc-img" src={item.icon.src} alt="" style={style} />;
    case "mono":
      inner = (
        <span className="svc-mono" style={{ fontSize: Math.round(size * 0.36) }}>
          {initials(item.name)}
        </span>
      );
  }
  return (
    <span className="svc" style={style}>
      {inner}
    </span>
  );
}

export function Avatar({ name, src, size = 40 }: { name: string; src?: string; size?: number }) {
  if (src) return <img className="avatar" src={src} alt="" style={{ width: size, height: size }} />;
  const h = hueOf(name);
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `hsl(${h} 22% 26%)`,
        color: `hsl(${h} 55% 82%)`,
      }}
    >
      {initials(name)}
    </span>
  );
}

export function FieldRow({ field, onCopy }: { field: Field; onCopy: (value: string, label: string) => void }) {
  const secret = isSecret(field);
  const [shown, setShown] = useState(false);
  const def = FIELD_DEFS[field.kind];
  const value = displayValue(field);
  const empty = !value;

  return (
    <div className="field-row">
      <span className="field-label">{field.label}</span>
      <span className={`field-value${def.mono ? " mono" : ""}${empty ? " is-empty" : ""}`}>
        {empty ? "не заполнено" : secret && !shown ? "•".repeat(Math.min(Math.max(value.length, 8), 14)) : value}
      </span>
      <span className="field-actions">
        {secret && !empty && (
          <button
            className="icon-btn"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? "Скрыть" : "Показать"}
            data-tip={shown ? "Скрыть" : "Показать"}
          >
            {shown ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
        {!empty && <CopyButton onClick={() => onCopy(field.value, field.label)} />}
      </span>
    </div>
  );
}

export function CopyButton({ onClick, label = "Скопировать" }: { onClick: () => void; label?: string }) {
  const [done, setDone] = useState(false);
  const t = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(t.current), []);
  return (
    <button
      className={`icon-btn${done ? " is-done" : ""}`}
      aria-label={label}
      data-tip={done ? "Скопировано" : label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
        setDone(true);
        window.clearTimeout(t.current);
        t.current = window.setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
    </button>
  );
}

/**
 * Один слой подсказок для всех элементов с data-tip.
 * Позиция считается по экрану и прижимается к краям окна — подсказка никогда не вылезает за рамку.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<{ text: string; rect: DOMRect; side: "top" | "right" } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    const show = (el: HTMLElement) => {
      const text = el.dataset.tip;
      if (!text || !el.isConnected || document.documentElement.classList.contains("is-sorting")) return;
      const inSidebar = !!el.closest(".sidebar");
      if (inSidebar && window.innerWidth > 760) return; // в широком окне подписи и так видны
      setTip({ text, rect: el.getBoundingClientRect(), side: inSidebar ? "right" : "top" });
    };
    const hide = () => {
      window.clearTimeout(timer);
      current = null;
      setTip(null);
    };
    const over = (e: MouseEvent) => {
      const el = (e.target as Element).closest<HTMLElement>("[data-tip]");
      if (el === current) return;
      window.clearTimeout(timer);
      setTip(null);
      current = el;
      if (el) timer = window.setTimeout(() => show(el), 280);
    };
    const focus = (e: FocusEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>("[data-tip]");
      if (el && el.matches(":focus-visible")) {
        current = el;
        show(el);
      }
    };
    // после клика текст подсказки мог смениться («Скопировано»)
    const click = () => window.setTimeout(() => current && show(current), 0);
    document.addEventListener("mouseover", over);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    // взялись за ручку перетаскивания — подсказка не должна висеть на старом месте
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest?.(".drag-handle")) hide();
    };
    document.addEventListener("click", click);
    document.addEventListener("pointerdown", down);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("mouseover", over);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("click", click);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const { rect: r, side } = tip;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const pad = 8;
    let x: number;
    let y: number;
    if (side === "right") {
      x = r.right + 10;
      y = r.top + r.height / 2 - h / 2;
    } else {
      x = r.left + r.width / 2 - w / 2;
      y = r.top - h - 6;
      if (y < pad) y = r.bottom + 6; // у верхнего края — показываем снизу
    }
    x = Math.min(Math.max(x, pad), window.innerWidth - w - pad);
    y = Math.min(Math.max(y, pad), window.innerHeight - h - pad);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={box} className="tooltip" role="tooltip">
      <span>{tip.text}</span>
    </div>
  );
}

/** Поле ввода в духе Material (outlined): подпись стоит как placeholder и при фокусе уезжает наверх */
export function TextField({
  label,
  value,
  onChange,
  type = "text",
  mono,
  autoFocus,
  onEnter,
  options,
  emptyOption,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  mono?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
  options?: string[];
  emptyOption?: string;
}) {
  const id = useId();
  const alwaysFloat = type === "date" || !!options;
  return (
    <div className={`tf${alwaysFloat ? " is-float" : ""}`}>
      {options ? (
        <select id={id} className="tf-input" value={value} onChange={(e) => onChange(e.target.value)}>
          {emptyOption !== undefined && <option value="">{emptyOption}</option>}
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className={`tf-input${mono ? " mono" : ""}`}
          type={type}
          value={value}
          placeholder=" "
          autoFocus={autoFocus}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
        />
      )}
      <label htmlFor={id} className="tf-label">
        {label}
      </label>
    </div>
  );
}

/** Удаление в два нажатия: первое спрашивает, второе удаляет */
export function ConfirmButton({
  children,
  confirmText = "Точно удалить?",
  onConfirm,
  className = "btn btn-ghost",
}: {
  children: ReactNode;
  confirmText?: string;
  onConfirm: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(id);
  }, [armed]);
  return (
    <button
      className={`${className}${armed ? " is-armed" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        if (armed) onConfirm();
        else setArmed(true);
      }}
    >
      {armed ? confirmText : children}
    </button>
  );
}

/** Значок Google для отметки «Авторизация через Google» */
export function GoogleMark({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A11.9 11.9 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
    </svg>
  );
}

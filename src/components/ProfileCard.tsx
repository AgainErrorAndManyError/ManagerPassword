import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Star } from "lucide-react";
import type { CatalogItem, Profile } from "../types";
import { profileEmails, profileServices } from "../lib/profile";
import { Avatar, ServiceIcon } from "./ui";

/** Шаг иконки в раскрытой связке: 26px + 5px отступ; «+N» занимает ~34px */
const KEY_STEP = 31;
const MORE_W = 34;

/** Сколько иконок влезает, даже когда связка раскрыта при наведении */
function useFitCount(total: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (!width) return { ref, count: Math.min(total, 6) };
  if (total * KEY_STEP - 5 <= width) return { ref, count: total };
  return { ref, count: Math.max(1, Math.floor((width - MORE_W) / KEY_STEP)) };
}

export function ProfileCard({
  profile,
  byId,
  onOpen,
  onToggleFavorite,
}: {
  profile: Profile;
  byId: Map<string, CatalogItem>;
  /** entryId — открыть профиль и прокрутить к этой записи */
  onOpen: (entryId?: string) => void;
  onToggleFavorite: () => void;
}) {
  const { primary, others } = profileEmails(profile, byId);
  const services = profileServices(profile, byId);
  const { ref, count } = useFitCount(services.length);
  const shown = services.slice(0, count);
  const hidden = services.slice(count);

  return (
    <article className="card" style={{ viewTransitionName: `card-${profile.id}` } as CSSProperties}>
      <button className="card-open" onClick={() => onOpen()} aria-label={`Открыть профиль ${profile.name}`} />

      <div className="card-head">
        <span style={{ viewTransitionName: `av-${profile.id}` } as CSSProperties} className="vt-avatar">
          <Avatar name={profile.name} src={profile.avatar} size={40} />
        </span>
        <div className="card-id">
          <span className="card-name">{profile.name}</span>
          {primary ? (
            <span className="card-mail">
              <span className="card-mail-addr">{primary}</span>
              {others.length > 0 && (
                <span className="more-mails" tabIndex={0} aria-label={`Ещё почты: ${others.join(", ")}`}>
                  ?
                  <span className="popover" role="tooltip">
                    <span className="popover-title">Другие почты</span>
                    {others.map((m) => (
                      <span key={m} className="popover-line">
                        {m}
                      </span>
                    ))}
                  </span>
                </span>
              )}
            </span>
          ) : (
            <span className="card-mail is-empty">Почта отсутствует</span>
          )}
        </div>
        <button
          className={`star-btn${profile.favorite ? " is-on" : ""}`}
          onClick={onToggleFavorite}
          aria-pressed={profile.favorite}
          aria-label={profile.favorite ? "Убрать из избранного" : "Добавить в избранное"}
          data-tip={profile.favorite ? "Убрать из избранного" : "В избранное"}
        >
          <Star size={16} />
        </button>
      </div>

      <div className="keyring" ref={ref} onClick={() => onOpen()}>
        {shown.length === 0 && <span className="keyring-empty">Записей пока нет</span>}
        {shown.map(({ item, entryId }) => (
          <span
            key={item.id}
            className="key"
            role="button"
            tabIndex={0}
            data-tip={item.name}
            aria-label={`Открыть ${item.name} в профиле ${profile.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(entryId);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              onOpen(entryId);
            }}
          >
            <ServiceIcon item={item} size={26} />
          </span>
        ))}
        {hidden.length > 0 && (
          <span className="key key-more" data-tip={hidden.map((s) => s.item.name).join(", ")}>
            +{hidden.length}
          </span>
        )}
      </div>
    </article>
  );
}

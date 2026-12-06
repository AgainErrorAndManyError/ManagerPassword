import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { NATIVE, flushVault } from "../lib/vault";

/**
 * Своя верхняя панель окна вместо системной: её цвет можно выбрать в настройках.
 * За пустое место панель перетаскивается, двойной щелчок разворачивает окно — как у обычного окна Windows.
 */
export function Titlebar() {
  const [maximized, setMaximized] = useState(false);
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    if (!NATIVE) return;
    const win = getCurrentWindow();
    const unlisten: Array<() => void> = [];
    let alive = true;
    const sync = () => win.isMaximized().then((m) => alive && setMaximized(m), () => {});
    sync();
    win.onResized(sync).then((u) => (alive ? unlisten.push(u) : u()));
    win.onFocusChanged(({ payload }) => alive && setFocused(payload)).then((u) => (alive ? unlisten.push(u) : u()));
    return () => {
      alive = false;
      unlisten.forEach((u) => u());
    };
  }, []);

  // рамка окна (body::after) прячется у развёрнутого окна и тускнеет у неактивного
  useEffect(() => {
    const root = document.documentElement.classList;
    root.toggle("is-window-maximized", maximized);
    root.toggle("is-window-blurred", !focused);
  }, [maximized, focused]);

  const act = (fn: (w: ReturnType<typeof getCurrentWindow>) => Promise<void>) => () => {
    if (NATIVE) fn(getCurrentWindow()).catch(() => {});
  };

  return (
    <header className={`titlebar${focused ? "" : " is-blurred"}`} data-tauri-drag-region>
      {/* силуэт значка цветом текста панели — подходит к любой теме и к цвету Windows */}
      <svg className="titlebar-icon" viewBox="0 0 24 24" aria-hidden>
        <path
          fillRule="evenodd"
          fill="currentColor"
          d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm5 4.2a2.6 2.6 0 0 0-1.35 4.82L9.9 16.8h4.2l-.75-4.78A2.6 2.6 0 0 0 12 7.2z"
        />
      </svg>
      <span className="titlebar-title">ManagerPassword</span>
      <div className="titlebar-controls">
        <button className="tb-btn" onClick={act((w) => w.minimize())} aria-label="Свернуть" tabIndex={-1}>
          <span className="tb-glyph">{""}</span>
        </button>
        <button
          className="tb-btn"
          onClick={act((w) => w.toggleMaximize())}
          aria-label={maximized ? "Восстановить" : "Развернуть"}
          tabIndex={-1}
        >
          <span className="tb-glyph">{maximized ? "" : ""}</span>
        </button>
        <button
          className="tb-btn tb-close"
          // перед закрытием дожидаемся, пока последние изменения лягут на диск
          onClick={act(async (w) => {
            await flushVault();
            await w.close();
          })}
          aria-label="Закрыть"
          tabIndex={-1}
        >
          <span className="tb-glyph">{""}</span>
        </button>
      </div>
    </header>
  );
}

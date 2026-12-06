import { flushSync } from "react-dom";

type StartVT = (cb: () => void) => { finished: Promise<void> };

/**
 * Обновление состояния с плавным переходом (View Transitions API, есть в WebView2).
 * kind = "page" — смена экрана: новый экран мягко въезжает.
 * Без kind — элементы с view-transition-name (карточки, записи) плавно переезжают на новые места.
 */
export function withTransition(update: () => void, kind?: "page") {
  const start = (document as unknown as { startViewTransition?: StartVT }).startViewTransition;
  if (!start || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  const root = document.documentElement;
  if (kind) root.dataset.vt = kind;
  const vt = start.call(document, () => flushSync(update));
  vt.finished.finally(() => {
    if (root.dataset.vt === kind) delete root.dataset.vt;
  });
}

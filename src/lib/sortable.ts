import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

interface Drag {
  id: string;
  from: number;
  over: number;
  dy: number;
  startY: number;
  tops: number[];
  heights: number[];
  /** Карточка доезжает до нового места, после чего порядок сохраняется */
  dropping: boolean;
  /** Прокрутка страницы в момент, когда взялись за ручку */
  startScroll: number;
}

/** Ближайший прокручиваемый родитель — его прокрутку учитываем, пока тянем */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** У краю страницы она сама прокручивается: зона и максимальная скорость (px за кадр) */
const EDGE = 56;
const EDGE_SPEED = 14;

const DROP_MS = 180;

/**
 * Перетаскивание элементов списка за ручку. Пока тянем, остальные элементы плавно расступаются,
 * а порядок меняется только когда элемент отпущен. Стрелки ↑/↓ на ручке двигают элемент без мыши.
 *
 * onReorder получает новый порядок id; animate=true — изменение можно показать view transition
 * (для клавиатуры), при перетаскивании анимацию уже сделал сам список.
 */
export function useSortable(ids: string[], onReorder: (ids: string[], animate: boolean) => void) {
  const refs = useRef(new Map<string, HTMLElement>());
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const [settling, setSettling] = useState(false);
  const scroller = useRef<HTMLElement | null>(null);
  const pointerY = useRef(0);
  const autoScroll = useRef(0);
  const cleanup = useRef<() => void>(() => {});

  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };

  const gapOf = (d: Drag) => (d.tops.length > 1 ? d.tops[1] - (d.tops[0] + d.heights[0]) : 0);

  /** На сколько сдвинуть элемент i, чтобы освободить место перетаскиваемому */
  const shiftOf = (d: Drag, i: number) => {
    const step = d.heights[d.from] + gapOf(d);
    if (d.from < i && i <= d.over) return -step;
    if (d.over <= i && i < d.from) return step;
    return 0;
  };

  /** Где окажется перетаскиваемый элемент, когда встанет на место over */
  const slotOffset = (d: Drag) => {
    const gap = gapOf(d);
    let off = 0;
    if (d.over > d.from) for (let i = d.from + 1; i <= d.over; i++) off += d.heights[i] + gap;
    else for (let i = d.over; i < d.from; i++) off -= d.heights[i] + gap;
    return off;
  };

  const commit = (d: Drag) => {
    if (d.over === d.from) {
      setDrag(null);
      return;
    }
    const next = [...ids];
    next.splice(d.from, 1);
    next.splice(d.over, 0, d.id);
    // новый порядок рисуется сразу на своих местах, без повторной анимации сдвигов
    setSettling(true);
    setDrag(null);
    onReorder(next, false);
    requestAnimationFrame(() => requestAnimationFrame(() => setSettling(false)));
  };

  /** Пересчитать положение по указателю и прокрутке: карточка всегда остаётся под мышью */
  const update = () => {
    const d = dragRef.current;
    if (!d || d.dropping) return;
    const scrolled = (scroller.current?.scrollTop ?? 0) - d.startScroll;
    const top = d.tops[d.from];
    const last = d.tops.length - 1;
    // не выходим за границы списка
    const min = d.tops[0] - top;
    const max = d.tops[last] + d.heights[last] - (top + d.heights[d.from]);
    const dy = Math.min(max, Math.max(min, pointerY.current - d.startY + scrolled));
    const center = top + d.heights[d.from] / 2 + dy;
    let over = 0;
    d.tops.forEach((t, i) => {
      if (i !== d.from && t + d.heights[i] / 2 < center) over++;
    });
    if (dy !== d.dy || over !== d.over) setDrag({ ...d, dy, over });
  };

  /** Пока указатель у верхнего или нижнего края страницы — плавно прокручиваем её */
  const tick = () => {
    const sc = scroller.current;
    if (!sc || !dragRef.current || dragRef.current.dropping) return;
    const r = sc.getBoundingClientRect();
    const y = pointerY.current;
    let v = 0;
    if (y < r.top + EDGE) v = -EDGE_SPEED * Math.min(1, (r.top + EDGE - y) / EDGE);
    else if (y > r.bottom - EDGE) v = EDGE_SPEED * Math.min(1, (y - (r.bottom - EDGE)) / EDGE);
    if (v) sc.scrollTop += v;
    autoScroll.current = requestAnimationFrame(tick);
  };

  const finish = () => {
    const d = dragRef.current;
    if (!d || d.dropping) return;
    cleanup.current();
    document.documentElement.classList.remove("is-sorting");
    setDrag({ ...d, dy: slotOffset(d), dropping: true });
    window.setTimeout(() => commit(d), DROP_MS);
  };

  const handleProps = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || dragRef.current || ids.length < 2) return;
      const rects = ids.map((i) => refs.current.get(i)!.getBoundingClientRect());
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      document.documentElement.classList.add("is-sorting");
      const from = ids.indexOf(id);
      const sc = scrollParent(refs.current.get(id) ?? null);
      scroller.current = sc;
      pointerY.current = e.clientY;
      const onScroll = () => update();
      sc?.addEventListener("scroll", onScroll, { passive: true });
      autoScroll.current = requestAnimationFrame(tick);
      cleanup.current = () => {
        sc?.removeEventListener("scroll", onScroll);
        cancelAnimationFrame(autoScroll.current);
      };
      setDrag({
        id,
        from,
        over: from,
        dy: 0,
        startY: e.clientY,
        tops: rects.map((r) => r.top),
        heights: rects.map((r) => r.height),
        dropping: false,
        startScroll: sc?.scrollTop ?? 0,
      });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      pointerY.current = e.clientY;
      update();
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (!dir) return;
      e.preventDefault();
      const i = ids.indexOf(id);
      const j = i + dir;
      if (j < 0 || j >= ids.length) return;
      const next = [...ids];
      [next[i], next[j]] = [next[j], next[i]];
      onReorder(next, true);
    },
  });

  const itemProps = (id: string) => {
    const d = drag;
    const i = ids.indexOf(id);
    let style: CSSProperties | undefined;
    let className = "";
    if (d) {
      const active = d.id === id;
      style = {
        transform: `translateY(${active ? d.dy : shiftOf(d, i)}px)`,
        transition: active && !d.dropping ? "none" : `transform ${DROP_MS}ms cubic-bezier(0.2, 0, 0, 1)`,
        position: "relative",
        zIndex: active ? 2 : undefined,
      };
      if (active) className = " is-dragging";
    } else if (settling) {
      style = { transition: "none" };
    }
    return {
      ref: (el: HTMLElement | null) => {
        if (el) refs.current.set(id, el);
        else refs.current.delete(id);
      },
      style,
      className,
    };
  };

  return { handleProps, itemProps, dragging: drag !== null };
}

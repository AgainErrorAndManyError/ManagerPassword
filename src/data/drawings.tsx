import type { ReactNode } from "react";

/**
 * Стилизованные значки для игр без готового логотипа.
 * Это не официальные логотипы — при желании их можно заменить своей картинкой в настройках каталога.
 */
export const DRAWINGS: Record<string, ReactNode> = {
  // скрещённые меч и топор
  forhonor: (
    <>
      <path d="M20 3.5v3.2L10.2 16.5 7.5 13.8 17.3 3.5z" fill="currentColor" />
      <path d="M5.2 12.2l6.6 6.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M8.6 15.4L4 20" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M7 7l12.5 12.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M3 10c0-3.9 3-7 7-7l1.6 1.6-6 6z" fill="currentColor" />
    </>
  ),
  // четырёхлучевая звезда с искрой — стилизация, не официальный логотип
  genshin: (
    <>
      <path d="M11 3c.7 4.6 3.4 7.3 8 8-4.6.7-7.3 3.4-8 8-.7-4.6-3.4-7.3-8-8 4.6-.7 7.3-3.4 8-8z" fill="currentColor" />
      <path d="M11 8.2c.3 1.5 1.3 2.5 2.8 2.8-1.5.3-2.5 1.3-2.8 2.8-.3-1.5-1.3-2.5-2.8-2.8 1.5-.3 2.5-1.3 2.8-2.8z" fill="var(--svc-bg, #1b1d21)" opacity="0.55" />
      <path d="M19 2.5c.25 1.4.85 2 2.25 2.25-1.4.25-2 .85-2.25 2.25-.25-1.4-.85-2-2.25-2.25 1.4-.25 2-.85 2.25-2.25z" fill="currentColor" />
    </>
  ),
  // ель на холме
  vintagestory: (
    <>
      <path d="M12 2.5l5 6.8h-2.6l4 5.7h-5V19h-2.8v-4H5.6l4-5.7H7z" fill="currentColor" />
      <path d="M3 21.5c2.6-1.9 5.6-2.8 9-2.8s6.4.9 9 2.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </>
  ),
};

export type Category = "games" | "software" | "sites" | "mail";

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "games", label: "Игры" },
  { id: "software", label: "Софт" },
  { id: "sites", label: "Сайты" },
  { id: "mail", label: "Почта" },
];

export const CATEGORY_LABEL: Record<Category, string> = {
  games: "Игры",
  software: "Софт",
  sites: "Сайты",
  mail: "Почта",
};

export type GlyphName = "shield" | "network";

export type IconSpec =
  | { kind: "brand"; key: string }
  | { kind: "glyph"; name: GlyphName }
  | { kind: "image"; src: string }
  /** Нарисованный значок из DRAWINGS (для игр, которых нет в simple-icons) */
  | { kind: "draw"; key: string }
  | { kind: "mono" };

export interface CatalogItem {
  id: string;
  category: Category;
  name: string;
  icon: IconSpec;
  /** Цвет плитки, если иконка не брендовая */
  color?: string;
  url?: string;
  custom?: boolean;
  /** Иконка по умолчанию, если пользователь поставил свою на встроенный сервис */
  defaultIcon?: IconSpec;
}

export type FieldKind =
  | "login"
  | "password"
  | "regDate"
  | "birthDate"
  | "gender"
  | "address"
  | "rebindEmail"
  | "phone"
  | "backupEmail"
  /** Отметка «вход через Google»: значение «да» или поле отсутствует */
  | "googleAuth"
  | "custom";

export interface Field {
  id: string;
  kind: FieldKind;
  label: string;
  value: string;
}

export interface Entry {
  id: string;
  serviceId: string;
  fields: Field[];
  /** Для почты: основная почта профиля */
  primary?: boolean;
}

export interface Profile {
  id: string;
  name: string;
  avatar?: string;
  favorite: boolean;
  entries: Entry[];
  /** Когда профиль добавлен — для сортировки «Недавно добавленные» */
  createdAt?: number;
}

import type { Category, Field, FieldKind } from "../types";

type InputKind = "text" | "date" | "gender" | "email" | "tel" | "password" | "check";

export const FIELD_DEFS: Record<FieldKind, { label: string; input: InputKind; secret?: boolean; mono?: boolean }> = {
  login: { label: "Логин", input: "text", mono: true },
  password: { label: "Пароль", input: "password", secret: true, mono: true },
  regDate: { label: "Дата регистрации", input: "date" },
  birthDate: { label: "Дата рождения", input: "date" },
  gender: { label: "Пол", input: "gender" },
  address: { label: "Адрес", input: "text" },
  rebindEmail: { label: "Перепривязанная почта", input: "email", mono: true },
  phone: { label: "Телефон", input: "tel", secret: true, mono: true },
  backupEmail: { label: "Резервная почта", input: "email", mono: true },
  googleAuth: { label: "Авторизация через Google", input: "check" },
  custom: { label: "Своё поле", input: "text" },
};

export const GENDERS = ["Мужской", "Женский", "Не указан"];

/** Дополнительные поля, которые можно добавить к записи (по умолчанию они скрыты под «Ещё») */
export function extraKinds(category: Category): FieldKind[] {
  const base: FieldKind[] = ["regDate", "birthDate", "gender", "address", "rebindEmail", "phone"];
  return category === "mail" ? ["backupEmail", ...base] : ["googleAuth", ...base];
}

/** Поля-отметки: показываются значком рядом с названием сервиса, а не строкой */
export const FLAG_KINDS: FieldKind[] = ["googleAuth"];

export function hasGoogleAuth(fields: Field[]): boolean {
  return fields.some((f) => f.kind === "googleAuth" && !!f.value);
}

export function uid(): string {
  return crypto.randomUUID();
}

export function makeField(kind: FieldKind, value = "", label?: string): Field {
  return { id: uid(), kind, label: label ?? FIELD_DEFS[kind].label, value };
}

export function defaultFields(category: Category): Field[] {
  if (category === "mail") {
    return [makeField("login", "", "Адрес почты"), makeField("password")];
  }
  return [makeField("login"), makeField("password")];
}

export function isSecret(field: Field): boolean {
  return !!FIELD_DEFS[field.kind].secret;
}

export function displayValue(field: Field): string {
  if (FIELD_DEFS[field.kind].input === "date" && /^\d{4}-\d{2}-\d{2}$/.test(field.value)) {
    const [y, m, d] = field.value.split("-");
    return `${d}.${m}.${y}`;
  }
  return field.value;
}

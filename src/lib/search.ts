import type { CatalogItem, Profile } from "../types";
import { isSecret } from "./fields";

const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = "йцукенгшщзхъфывапролджэячсмитьбюё";

/** «вщеф» → «dota»: запрос, набранный не в той раскладке */
function swapLayout(s: string): string {
  let out = "";
  for (const ch of s) {
    const i = EN.indexOf(ch);
    if (i >= 0) out += RU[i];
    else {
      const j = RU.indexOf(ch);
      out += j >= 0 ? EN[j] : ch;
    }
  }
  return out;
}

export function norm(s: string): string {
  return s.toLowerCase().replace(/ё/g, "е").trim();
}

function subsequence(needle: string, word: string): boolean {
  let i = 0;
  for (const c of word) {
    if (c === needle[i]) i++;
    if (i === needle.length) return true;
  }
  return false;
}

function tokenMatches(token: string, hay: string, words: string[]): boolean {
  if (hay.includes(token)) return true;
  return token.length >= 3 && words.some((w) => w.length >= token.length && subsequence(token, w));
}

export function matches(query: string, haystack: string): boolean {
  const q = norm(query);
  if (!q) return true;
  const hay = norm(haystack);
  const words = hay.split(/[\s@._\-]+/).filter(Boolean);
  return [q, swapLayout(q)].some((variant) =>
    variant.split(/\s+/).every((t) => tokenMatches(t, hay, words)),
  );
}

export function profileHaystack(p: Profile, byId: Map<string, CatalogItem>): string {
  const parts = [p.name];
  for (const e of p.entries) {
    const svc = byId.get(e.serviceId);
    if (svc) parts.push(svc.name);
    for (const f of e.fields) {
      if (f.kind === "googleAuth") {
        if (f.value) parts.push("google гугл");
      } else if (!isSecret(f) && f.value) parts.push(f.value);
    }
  }
  return parts.join(" ");
}

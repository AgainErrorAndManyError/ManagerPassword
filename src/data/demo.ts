import type { Entry, Profile } from "../types";
import { makeField, uid } from "../lib/fields";

function entry(serviceId: string, login: string, password: string, extra: Entry["fields"] = [], primary?: boolean): Entry {
  const loginLabel = serviceId === "gmail" ? "Адрес почты" : undefined;
  return {
    id: uid(),
    serviceId,
    primary,
    fields: [makeField("login", login, loginLabel), makeField("password", password), ...extra],
  };
}

/** Вымышленные данные только для визуальной проверки прототипа */
export const DEMO_PROFILES: Profile[] = [
  {
    id: uid(),
    name: "Nightowl",
    favorite: true,
    createdAt: Date.now() - 1 * 86_400_000,
    entries: [
      entry("gmail", "nightowl.demo@gmail.com", "tR4!vq-9Lm", [makeField("backupEmail", "owl.reserve@gmail.com")], true),
      entry("gmail", "owl.second@gmail.com", "Qz7#pp1k"),
      entry("leagueoflegends", "NightOwlEUW", "ow1_Lane_44", [makeField("regDate", "2019-03-14")]),
      entry("dota2", "night_owl_d2", "Ancient#2024", [makeField("phone", "+7 900 123-45-67")]),
      entry("github", "nightowl-dev", "gh_Pass_8812"),
      entry("figma", "nightowl.demo@gmail.com", "fig-Ma_551"),
      entry("youtube", "nightowl.demo@gmail.com", "yt_watch_77"),
      entry("vpn", "owl-vpn", "vpn_9f2k1"),
      entry("cursor", "nightowl.demo@gmail.com", "cur_s0r!"),
    ],
  },
  {
    id: uid(),
    name: "Shadow Fox",
    favorite: true,
    createdAt: Date.now() - 2 * 86_400_000,
    entries: [
      entry("gmail", "shadowfox.acc@gmail.com", "Fx!9910aa", [], true),
      entry("forhonor", "ShadowFox_FH", "steel&Blade3", [makeField("birthDate", "2000-07-02"), makeField("gender", "Мужской")]),
      entry("vintagestory", "sfox", "clay_pot_12"),
      entry("leagueoflegends", "FoxSmurf", "smurf_44_x"),
    ],
  },
  {
    id: uid(),
    name: "Рабочий",
    favorite: false,
    createdAt: Date.now() - 3 * 86_400_000,
    entries: [
      entry("gmail", "work.mail.demo@gmail.com", "W0rk!ng_25", [makeField("backupEmail", "work.backup@gmail.com")], true),
      entry("github", "work-demo", "gh_work_771"),
      entry("postgresql", "postgres", "pg_local_1"),
      entry("mysql", "root", "my_sql_root"),
      entry("claude", "work.mail.demo@gmail.com", "cl_aude_09"),
      entry("chrome", "work.mail.demo@gmail.com", "chr_9921"),
      entry("proxy", "proxyuser", "px_3381", [makeField("address", "185.12.44.10:8080"), makeField("custom", "Нидерланды", "Страна")]),
    ],
  },
  {
    id: uid(),
    name: "Ladder smurf",
    favorite: false,
    createdAt: Date.now() - 4 * 86_400_000,
    entries: [
      entry("dota2", "smurf_ladder_1", "mmr_push_42"),
      entry("dota2", "smurf_ladder_2", "mmr_push_43"),
    ],
  },
  {
    id: uid(),
    name: "Brave sync",
    favorite: false,
    createdAt: Date.now() - 5 * 86_400_000,
    entries: [
      entry("gmail", "brave.sync.demo@gmail.com", "Br4ve_s"),
      entry("brave", "brave.sync.demo@gmail.com", "sync_chain_words"),
      entry("firefox", "brave.sync.demo@gmail.com", "fx_acc_12"),
    ],
  },
];

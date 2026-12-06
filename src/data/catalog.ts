import {
  siBrave,
  siClaude,
  siCursor,
  siDota2,
  siFigma,
  siFirefox,
  siGithub,
  siGmail,
  siGooglechrome,
  siLeagueoflegends,
  siMysql,
  siPostgresql,
  siYoutube,
} from "simple-icons";
import type { CatalogItem } from "../types";

export const BRANDS: Record<string, { path: string; hex: string }> = {
  leagueoflegends: siLeagueoflegends,
  dota2: siDota2,
  github: siGithub,
  figma: siFigma,
  firefox: siFirefox,
  chrome: siGooglechrome,
  brave: siBrave,
  claude: siClaude,
  cursor: siCursor,
  postgresql: siPostgresql,
  mysql: siMysql,
  youtube: siYoutube,
  gmail: siGmail,
};

const brand = (id: string, category: CatalogItem["category"], name: string, url?: string): CatalogItem => ({
  id,
  category,
  name,
  icon: { kind: "brand", key: id },
  url,
});

export const DEFAULT_CATALOG: CatalogItem[] = [
  brand("leagueoflegends", "games", "League of Legends"),
  brand("dota2", "games", "Dota 2"),
  { id: "forhonor", category: "games", name: "For Honor", icon: { kind: "draw", key: "forhonor" }, color: "#C9A45C" },
  { id: "vintagestory", category: "games", name: "Vintage Story", icon: { kind: "draw", key: "vintagestory" }, color: "#8DB45E" },
  { id: "genshin", category: "games", name: "Genshin Impact", icon: { kind: "draw", key: "genshin" }, color: "#E7C878" },

  brand("github", "software", "GitHub"),
  brand("figma", "software", "Figma"),
  brand("firefox", "software", "Firefox"),
  brand("chrome", "software", "Chrome"),
  brand("brave", "software", "Brave"),
  brand("claude", "software", "Claude"),
  brand("cursor", "software", "Cursor"),
  brand("postgresql", "software", "PostgreSQL"),
  brand("mysql", "software", "MySQL"),
  { id: "vpn", category: "software", name: "VPN", icon: { kind: "glyph", name: "shield" }, color: "#5FB3A1" },
  { id: "proxy", category: "software", name: "Proxy", icon: { kind: "glyph", name: "network" }, color: "#A38BD8" },

  brand("youtube", "sites", "YouTube", "https://youtube.com"),

  brand("gmail", "mail", "Gmail", "https://mail.google.com"),
];

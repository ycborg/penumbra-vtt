import type { LucideIcon } from "lucide-react";
import { Shield, ShieldPlus, Flame, Sword, Swords, Axe, Heart, Star, Sparkles, Zap, Feather, Bird, Eye, Crosshair, Hourglass, Sun, Moon, Music, HandMetal, Droplet, Leaf, Snowflake, Crown, Wand2, Wind, Gem, Footprints, Skull } from "lucide-react";
import type { IconNode } from "./conditions";

/** Ícones genéricos para os marcadores que cada mesa cria (Fúria, Bênção...). Gerado do lucide-react instalado. */
export interface MarkerIcon { key: string; label: string; Icon: LucideIcon; nodes: IconNode }

export const MARKER_ICONS: MarkerIcon[] = [
  { key: "shield", label: "escudo", Icon: Shield, nodes: [["path",{"d":"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"}]] },
  { key: "shield-plus", label: "escudo +", Icon: ShieldPlus, nodes: [["path",{"d":"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"}],["path",{"d":"M8 11h8"}],["path",{"d":"M12 15V7"}]] },
  { key: "flame", label: "chama", Icon: Flame, nodes: [["path",{"d":"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"}]] },
  { key: "sword", label: "espada", Icon: Sword, nodes: [["polyline",{"points":"14.5 17.5 3 6 3 3 6 3 17.5 14.5"}],["line",{"x1":"13","x2":"19","y1":"19","y2":"13"}],["line",{"x1":"16","x2":"20","y1":"16","y2":"20"}],["line",{"x1":"19","x2":"21","y1":"21","y2":"19"}]] },
  { key: "swords", label: "espadas", Icon: Swords, nodes: [["polyline",{"points":"14.5 17.5 3 6 3 3 6 3 17.5 14.5"}],["line",{"x1":"13","x2":"19","y1":"19","y2":"13"}],["line",{"x1":"16","x2":"20","y1":"16","y2":"20"}],["line",{"x1":"19","x2":"21","y1":"21","y2":"19"}],["polyline",{"points":"14.5 6.5 18 3 21 3 21 6 17.5 9.5"}],["line",{"x1":"5","x2":"9","y1":"14","y2":"18"}],["line",{"x1":"7","x2":"4","y1":"17","y2":"20"}],["line",{"x1":"3","x2":"5","y1":"19","y2":"21"}]] },
  { key: "axe", label: "machado", Icon: Axe, nodes: [["path",{"d":"m14 12-8.5 8.5a2.12 2.12 0 1 1-3-3L11 9"}],["path",{"d":"M15 13 9 7l4-4 6 6h3a8 8 0 0 1-7 7z"}]] },
  { key: "heart", label: "coração", Icon: Heart, nodes: [["path",{"d":"M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"}]] },
  { key: "star", label: "estrela", Icon: Star, nodes: [["polygon",{"points":"12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"}]] },
  { key: "sparkles", label: "brilho", Icon: Sparkles, nodes: [["path",{"d":"m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"}],["path",{"d":"M5 3v4"}],["path",{"d":"M19 17v4"}],["path",{"d":"M3 5h4"}],["path",{"d":"M17 19h4"}]] },
  { key: "zap", label: "raio", Icon: Zap, nodes: [["polygon",{"points":"13 2 3 14 12 14 11 22 21 10 12 10 13 2"}]] },
  { key: "feather", label: "pena", Icon: Feather, nodes: [["path",{"d":"M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"}],["line",{"x1":"16","x2":"2","y1":"8","y2":"22"}],["line",{"x1":"17.5","x2":"9","y1":"15","y2":"15"}]] },
  { key: "bird", label: "asas", Icon: Bird, nodes: [["path",{"d":"M16 7h.01"}],["path",{"d":"M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20"}],["path",{"d":"m20 7 2 .5-2 .5"}],["path",{"d":"M10 18v3"}],["path",{"d":"M14 17.75V21"}],["path",{"d":"M7 18a6 6 0 0 0 3.84-10.61"}]] },
  { key: "eye", label: "olho", Icon: Eye, nodes: [["path",{"d":"M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"}],["circle",{"cx":"12","cy":"12","r":"3"}]] },
  { key: "crosshair", label: "alvo", Icon: Crosshair, nodes: [["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"22","x2":"18","y1":"12","y2":"12"}],["line",{"x1":"6","x2":"2","y1":"12","y2":"12"}],["line",{"x1":"12","x2":"12","y1":"6","y2":"2"}],["line",{"x1":"12","x2":"12","y1":"22","y2":"18"}]] },
  { key: "hourglass", label: "ampulheta", Icon: Hourglass, nodes: [["path",{"d":"M5 22h14"}],["path",{"d":"M5 2h14"}],["path",{"d":"M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"}],["path",{"d":"M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"}]] },
  { key: "sun", label: "sol", Icon: Sun, nodes: [["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]] },
  { key: "moon", label: "lua", Icon: Moon, nodes: [["path",{"d":"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"}]] },
  { key: "music", label: "música", Icon: Music, nodes: [["path",{"d":"M9 18V5l12-2v13"}],["circle",{"cx":"6","cy":"18","r":"3"}],["circle",{"cx":"18","cy":"16","r":"3"}]] },
  { key: "hand-metal", label: "punho", Icon: HandMetal, nodes: [["path",{"d":"M18 12.5V10a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v1.4"}],["path",{"d":"M14 11V9a2 2 0 1 0-4 0v2"}],["path",{"d":"M10 10.5V5a2 2 0 1 0-4 0v9"}],["path",{"d":"m7 15-1.76-1.76a2 2 0 0 0-2.83 2.82l3.6 3.6C7.5 21.14 9.2 22 12 22h2a8 8 0 0 0 8-8V7a2 2 0 1 0-4 0v5"}]] },
  { key: "droplet", label: "gota", Icon: Droplet, nodes: [["path",{"d":"M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"}]] },
  { key: "leaf", label: "folha", Icon: Leaf, nodes: [["path",{"d":"M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"}],["path",{"d":"M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"}]] },
  { key: "snowflake", label: "gelo", Icon: Snowflake, nodes: [["line",{"x1":"2","x2":"22","y1":"12","y2":"12"}],["line",{"x1":"12","x2":"12","y1":"2","y2":"22"}],["path",{"d":"m20 16-4-4 4-4"}],["path",{"d":"m4 8 4 4-4 4"}],["path",{"d":"m16 4-4 4-4-4"}],["path",{"d":"m8 20 4-4 4 4"}]] },
  { key: "crown", label: "coroa", Icon: Crown, nodes: [["path",{"d":"m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"}]] },
  { key: "wand-2", label: "varinha", Icon: Wand2, nodes: [["path",{"d":"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"}],["path",{"d":"m14 7 3 3"}],["path",{"d":"M5 6v4"}],["path",{"d":"M19 14v4"}],["path",{"d":"M10 2v2"}],["path",{"d":"M7 8H3"}],["path",{"d":"M21 16h-4"}],["path",{"d":"M11 3H9"}]] },
  { key: "wind", label: "vento", Icon: Wind, nodes: [["path",{"d":"M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"}],["path",{"d":"M9.6 4.6A2 2 0 1 1 11 8H2"}],["path",{"d":"M12.6 19.4A2 2 0 1 0 14 16H2"}]] },
  { key: "gem", label: "gema", Icon: Gem, nodes: [["path",{"d":"M6 3h12l4 6-10 13L2 9Z"}],["path",{"d":"M11 3 8 9l4 13 4-13-3-6"}],["path",{"d":"M2 9h20"}]] },
  { key: "footprints", label: "pegadas", Icon: Footprints, nodes: [["path",{"d":"M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"}],["path",{"d":"M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"}],["path",{"d":"M16 17h4"}],["path",{"d":"M4 13h4"}]] },
  { key: "skull", label: "caveira", Icon: Skull, nodes: [["circle",{"cx":"9","cy":"12","r":"1"}],["circle",{"cx":"15","cy":"12","r":"1"}],["path",{"d":"M8 20v2h8v-2"}],["path",{"d":"m12.5 17-.5-1-.5 1h1z"}],["path",{"d":"M16 20a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20"}]] },
];

export const MARKER_ICON_BY_KEY = new Map(MARKER_ICONS.map(i => [i.key, i]));

/** Cores dos marcadores: as mesmas famílias das condições, foscas para combinar com a mesa. */
export const MARKER_COLORS = ["#c9a24f", "#c9584a", "#d77a93", "#b98bc0", "#7fa3d8", "#6fb5b0", "#86b85a", "#a8a296"];

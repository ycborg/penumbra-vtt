import type { LucideIcon } from "lucide-react";
import { ChevronsDown, Grab, Link, Sparkles, Zap, Mountain, EyeOff, EarOff, Frown, Heart, FlaskConical, Droplet, Ban, Ghost, Moon, BatteryLow, Brain } from "lucide-react";

/** Elemento de um ícone do lucide (24×24, traço 2), para desenhar no canvas. Gerado a partir do lucide-react instalado. */
export type IconNode = [string, Record<string, string>][];

export interface ConditionDef {
  key: string;
  name: string;
  /** Resumo curto (dica ao passar o mouse). */
  desc: string;
  color: string;
  Icon: LucideIcon;
  nodes: IconNode;
}

/** Condições do D&D 5e (mais Sangrando e Concentrando, que toda mesa usa). A ordem é a da lista na ficha. */
export const CONDITIONS: ConditionDef[] = [
  { key: "caido", name: "Caído", desc: "No chão. Quem ataca de perto tem vantagem; de longe, desvantagem.", color: "#c9a24f", Icon: ChevronsDown, nodes: [["path",{"d":"m7 6 5 5 5-5"}],["path",{"d":"m7 13 5 5 5-5"}]] },
  { key: "agarrado", name: "Agarrado", desc: "Deslocamento zero enquanto estiver preso.", color: "#c08250", Icon: Grab, nodes: [["path",{"d":"M18 11.5V9a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v1.4"}],["path",{"d":"M14 10V8a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2"}],["path",{"d":"M10 9.9V9a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v5"}],["path",{"d":"M6 14v0a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0"}],["path",{"d":"M18 11v0a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8 2 2 0 1 1 4 0"}]] },
  { key: "contido", name: "Contido", desc: "Deslocamento zero; ataques contra ele têm vantagem.", color: "#a39278", Icon: Link, nodes: [["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]] },
  { key: "atordoado", name: "Atordoado", desc: "Incapacitado; falha em testes de Força e Destreza.", color: "#e0c870", Icon: Sparkles, nodes: [["path",{"d":"m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"}],["path",{"d":"M5 3v4"}],["path",{"d":"M19 17v4"}],["path",{"d":"M3 5h4"}],["path",{"d":"M17 19h4"}]] },
  { key: "paralisado", name: "Paralisado", desc: "Incapacitado e imóvel; acertos de perto viram críticos.", color: "#e8d25a", Icon: Zap, nodes: [["polygon",{"points":"13 2 3 14 12 14 11 22 21 10 12 10 13 2"}]] },
  { key: "petrificado", name: "Petrificado", desc: "Virou pedra: incapacitado e resistente a dano.", color: "#a8a296", Icon: Mountain, nodes: [["path",{"d":"m8 3 4 8 5-5 5 15H2L8 3z"}]] },
  { key: "cego", name: "Cego", desc: "Não enxerga; seus ataques têm desvantagem.", color: "#8fa3b5", Icon: EyeOff, nodes: [["path",{"d":"M9.88 9.88a3 3 0 1 0 4.24 4.24"}],["path",{"d":"M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"}],["path",{"d":"M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"}],["line",{"x1":"2","x2":"22","y1":"2","y2":"22"}]] },
  { key: "surdo", name: "Surdo", desc: "Não ouve nada.", color: "#8fa3b5", Icon: EarOff, nodes: [["path",{"d":"M6 18.5a3.5 3.5 0 1 0 7 0c0-1.57.92-2.52 2.04-3.46"}],["path",{"d":"M6 8.5c0-.75.13-1.47.36-2.14"}],["path",{"d":"M8.8 3.15A6.5 6.5 0 0 1 19 8.5c0 1.63-.44 2.81-1.09 3.76"}],["path",{"d":"M12.5 6A2.5 2.5 0 0 1 15 8.5M10 13a2 2 0 0 0 1.82-1.18"}],["line",{"x1":"2","x2":"22","y1":"2","y2":"22"}]] },
  { key: "amedrontado", name: "Amedrontado", desc: "Desvantagem enquanto vê a fonte do medo.", color: "#b98bc0", Icon: Frown, nodes: [["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M16 16s-1.5-2-4-2-4 2-4 2"}],["line",{"x1":"9","x2":"9.01","y1":"9","y2":"9"}],["line",{"x1":"15","x2":"15.01","y1":"9","y2":"9"}]] },
  { key: "enfeiticado", name: "Enfeitiçado", desc: "Não ataca quem o enfeitiçou.", color: "#d77a93", Icon: Heart, nodes: [["path",{"d":"M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"}]] },
  { key: "envenenado", name: "Envenenado", desc: "Desvantagem em ataques e testes.", color: "#86b85a", Icon: FlaskConical, nodes: [["path",{"d":"M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"}],["path",{"d":"M8.5 2h7"}],["path",{"d":"M7 16h10"}]] },
  { key: "sangrando", name: "Sangrando", desc: "Perde vida a cada turno.", color: "#c9584a", Icon: Droplet, nodes: [["path",{"d":"M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"}]] },
  { key: "incapacitado", name: "Incapacitado", desc: "Não age nem reage.", color: "#c9584a", Icon: Ban, nodes: [["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m4.9 4.9 14.2 14.2"}]] },
  { key: "invisivel", name: "Invisível", desc: "Não pode ser visto sem magia.", color: "#b8ccd8", Icon: Ghost, nodes: [["path",{"d":"M9 10h.01"}],["path",{"d":"M15 10h.01"}],["path",{"d":"M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z"}]] },
  { key: "inconsciente", name: "Inconsciente", desc: "Caído e incapacitado; não percebe o que acontece.", color: "#7f93bd", Icon: Moon, nodes: [["path",{"d":"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"}]] },
  { key: "exausto", name: "Exausto", desc: "Cansaço acumulado: penalidades crescentes.", color: "#c9a24f", Icon: BatteryLow, nodes: [["rect",{"width":"16","height":"10","x":"2","y":"7","rx":"2","ry":"2"}],["line",{"x1":"22","x2":"22","y1":"11","y2":"13"}],["line",{"x1":"6","x2":"6","y1":"11","y2":"13"}]] },
  { key: "concentrando", name: "Concentrando", desc: "Mantendo uma magia: dano pode quebrar a concentração.", color: "#7fa3d8", Icon: Brain, nodes: [["path",{"d":"M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z"}],["path",{"d":"M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z"}]] },
];

export const CONDITION_BY_KEY = new Map(CONDITIONS.map(c => [c.key, c]));

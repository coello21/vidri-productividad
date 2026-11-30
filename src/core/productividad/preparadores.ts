/**
 * Reporte de preparadores: lo preparado por tipo de pedido, por persona (preparado, negado y meta) y el mejor de cada zona.
 * Usa las mismas reglas de Productividad (calculo.ts: orden válida, horas sin traslape, listado y metas) y las líneas
 * preparadas / negadas por preparador del Radar (radar_dias.data.preps = "código - NOMBRE" → [negadas, preparadas]).
 */
import { Productividad, acum, sumar, horas, valida, FUERA_DE_NEJAPA, type Acum } from './calculo';
import { GLOBAL, categoria, clave, meta, metaZona, zona, type Categoria } from './listado';
import type { Orden } from './parseo';

/** Tipos del reporte: Venta junta Ventas de tienda y Ventas en línea. */
export type Tipo = 'exi' | 'ven' | 'b2b' | 'rot' | 'otr';
export const TIPOS: [Tipo, string][] = [['exi', 'Existencia'], ['ven', 'Venta'], ['b2b', 'B2B'], ['rot', 'Rotación'], ['otr', 'Otros']];
export const tipoDe = (c: Categoria): Tipo => (c === 'lin' ? 'ven' : c);

/** Líneas del Radar por preparador en un día: clave(nombre) → [negadas, preparadas]. */
export type RadarDia = Map<string, [number, number]>;
/** "0009995 - NOMBRE APELLIDO" → clave del nombre (igual que la del listado de Productividad). */
export const claveRadar = (k: string) => clave(k.replace(/^\s*\d+\s*-\s*/, ''));
export function radarDia(preps: Record<string, [number, number]> | null | undefined): RadarDia {
  const m: RadarDia = new Map();
  for (const k in preps || {}) {
    const v = preps![k], c = claveRadar(k), a = m.get(c) || [0, 0];
    a[0] += Number(v?.[0]) || 0; a[1] += Number(v?.[1]) || 0; m.set(c, a);
  }
  return m;
}

/** Meta de una orden (igual que la capacidad de Productividad): zona en Existencia de una sola zona; Ventas, Ventas en línea y B2B con la suya; lo demás, la global. */
export function metaDeOrden(o: Orden): { grupo: string; m: number } | null {
  const c = categoria(o[4]);
  if (c === 'b2b') return { grupo: 'Ventas Corporativas', m: meta('VENTAS CORPORATIVAS')!.m };
  if (c === 'lin') return { grupo: 'Ventas en Linea', m: meta('VENTAS EN LINEA')!.m };
  if (c === 'ven') return { grupo: 'Ventas', m: meta('VENTAS')!.m };
  if (c === 'exi') { const z = zona(o[6]); if (z.l.length === 1) return { grupo: z.k, m: metaZona(z.k).m }; }
  return null;
}
/** Grupos donde se elige al mejor: zonas de Existencia (una sola zona por orden) y los tres de ventas. */
const ordenGrupo = (g: string) => { const z = zona(g); return g.startsWith('Ventas') ? 200 + (g === 'Ventas' ? 0 : g === 'Ventas en Linea' ? 1 : 2) : z.n; };

export interface FilaPrep {
  pk: string; nombre: string; grupo: string; zona: string;
  skus: number;          // todo lo que preparó (órdenes válidas y no válidas)
  skusV: number; hrs: number; rate: number | null;   // solo órdenes válidas (ritmo)
  pctMeta: number | null; cumple: boolean | null;     // % de su meta: Σ(SKUs ÷ meta de la orden) ÷ horas
  prep: number; neg: number; pctNeg: number | null;   // líneas del Radar
}
export interface Mejor { grupo: string; meta: number; pctMeta: FilaGrupo | null; skus: FilaGrupo | null; negados: FilaGrupo | null }
export interface FilaGrupo { pk: string; nombre: string; ord: number; skus: number; hrs: number; rate: number | null; pctMeta: number | null; pctNeg: number | null }

export class Preparadores {
  constructor(public P: Productividad, public radar: Map<string, RadarDia>) {}

  /** Lo que cuenta en «SKUs preparados» de Productividad: todo lo del listado, lo de los demás en zonas de Nejapa y las órdenes del Rpt. */
  private cuenta(o: Orden): boolean {
    if (this.P.idx.has(clave(o[1]))) return true;
    if (!o[6] && o[7] == null) return true;
    const l = zona(o[6]).l; return l.length > 0 && !l.some((z) => FUERA_DE_NEJAPA.has(z));
  }

  /** SKUs preparados por día y tipo. */
  porTipo(d1: string, d2: string): Map<string, Record<Tipo, number>> {
    const R = new Map<string, Record<Tipo, number>>();
    for (const o of this.P.db.values()) {
      const d = o[5]; if (d < d1 || d > d2 || !this.cuenta(o)) continue;
      let r = R.get(d); if (!r) R.set(d, (r = { exi: 0, ven: 0, b2b: 0, rot: 0, otr: 0 }));
      r[tipoDe(categoria(o[4]))] += o[2];
    }
    return R;
  }

  /** Líneas del Radar en el período: total y por persona. */
  lineas(d1: string, d2: string) {
    const per = new Map<string, [number, number]>(); let neg = 0, prep = 0;
    for (const [d, m] of this.radar) {
      if (d < d1 || d > d2) continue;
      for (const [k, v] of m) { const a = per.get(k) || [0, 0]; a[0] += v[0]; a[1] += v[1]; per.set(k, a); neg += v[0]; prep += v[1]; }
    }
    return { per, neg, prep };
  }

  /** Una fila por preparador del listado. */
  personas(d1: string, d2: string): FilaPrep[] {
    const L = this.lineas(d1, d2).per, A = new Map<string, { s: string[]; skus: number; t: Acum; std: number; gr: Map<string, number> }>();
    for (const o of this.P.db.values()) {
      if (o[5] < d1 || o[5] > d2) continue;
      const k = clave(o[1]), s = this.P.idx.get(k); if (!s) continue;
      let a = A.get(k); if (!a) A.set(k, (a = { s: [s[1], s[2]], skus: 0, t: acum(), std: 0, gr: new Map() }));
      a.skus += o[2];
      if (!valida(o[2], o[3])) continue;
      sumar(a.t, o);
      const md = metaDeOrden(o); a.std += o[2] / (md ? md.m : GLOBAL.m);
      const g = md ? md.grupo : (zona(o[6]).k || 'Sin zona'); a.gr.set(g, (a.gr.get(g) || 0) + o[2]);
    }
    const out: FilaPrep[] = [];
    for (const [pk, a] of A) {
      const hrs = horas(a.t), rate = hrs > 0 ? a.t.k / hrs : null, pctMeta = hrs > 0 ? a.std / hrs * 100 : null;
      const zonaP = [...a.gr].sort((x, y) => y[1] - x[1])[0]?.[0] || '';
      const [neg, prep] = L.get(pk) || [0, 0];
      out.push({ pk, nombre: a.s[0], grupo: a.s[1], zona: zonaP, skus: a.skus, skusV: a.t.k, hrs, rate, pctMeta, cumple: pctMeta == null ? null : pctMeta >= 100,
        prep, neg, pctNeg: prep + neg > 0 ? neg / (prep + neg) * 100 : null });
    }
    // también quien solo aparece en el Radar (negó o preparó líneas sin órdenes en Productividad ese período)
    for (const [pk, [neg, prep]] of L) {
      if (A.has(pk)) continue; const s = this.P.idx.get(pk); if (!s) continue;
      out.push({ pk, nombre: s[1], grupo: s[2], zona: '', skus: 0, skusV: 0, hrs: 0, rate: null, pctMeta: null, cumple: null, prep, neg, pctNeg: prep + neg > 0 ? neg / (prep + neg) * 100 : null });
    }
    return out;
  }

  /** El mejor de cada zona con los tres criterios. Solo personas con 3 órdenes válidas o más en esa zona (como Productividad, que pone en gris las de menos). */
  mejores(d1: string, d2: string, minOrd = 3): Mejor[] {
    const L = this.lineas(d1, d2).per, G = new Map<string, Map<string, { nombre: string; ord: number; t: Acum }>>(), M = new Map<string, number>();
    for (const o of this.P.db.values()) {
      if (o[5] < d1 || o[5] > d2 || !valida(o[2], o[3])) continue;
      const k = clave(o[1]), s = this.P.idx.get(k); if (!s) continue;
      const md = metaDeOrden(o); if (!md) continue;
      M.set(md.grupo, md.m);
      let g = G.get(md.grupo); if (!g) G.set(md.grupo, (g = new Map()));
      let p = g.get(k); if (!p) g.set(k, (p = { nombre: s[1], ord: 0, t: acum() }));
      p.ord++; sumar(p.t, o);
    }
    const out: Mejor[] = [];
    for (const [grupo, g] of G) {
      const m = M.get(grupo)!;
      const F: FilaGrupo[] = [...g].map(([pk, p]) => {
        const hrs = horas(p.t), rate = hrs > 0 ? p.t.k / hrs : null, [neg, prep] = L.get(pk) || [0, 0];
        return { pk, nombre: p.nombre, ord: p.ord, skus: p.t.k, hrs, rate, pctMeta: rate == null ? null : rate / m * 100, pctNeg: prep + neg > 0 ? neg / (prep + neg) * 100 : null };
      }).filter((x) => x.ord >= minOrd && x.rate != null);
      const top = <T>(arr: T[], cmp: (a: T, b: T) => number) => (arr.length ? arr.slice().sort(cmp)[0] : null);
      out.push({
        grupo, meta: m,
        pctMeta: top(F, (a, b) => b.pctMeta! - a.pctMeta!),
        skus: top(F, (a, b) => b.skus - a.skus),
        negados: top(F.filter((x) => x.pctMeta! >= 100 && x.pctNeg != null), (a, b) => a.pctNeg! - b.pctNeg! || b.pctMeta! - a.pctMeta!),
      });
    }
    return out.sort((a, b) => ordenGrupo(a.grupo) - ordenGrupo(b.grupo) || a.grupo.localeCompare(b.grupo));
  }
}

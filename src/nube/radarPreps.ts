/**
 * Líneas preparadas y negadas por preparador, del Radar (solo lectura): radar_dias (desde el 24-ago-2026) y
 * radar_hist (2-ene al 22-ago-2026). Se lee solo `data->preps` de cada día, no el día completo.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { radarDia, type RadarDia } from '../core/productividad/preparadores';
import { msjError } from './util';

export async function leerRadarPreps(sb: SupabaseClient, desde: string | null): Promise<Map<string, RadarDia>> {
  const R = new Map<string, RadarDia>();
  for (const tabla of ['radar_hist', 'radar_dias']) {
    let ultimo = desde ? addDia(desde, -1) : '0000-00-00';
    for (;;) {
      const r = await sb.from(tabla).select('fecha,preps:data->preps').gt('fecha', ultimo).order('fecha').limit(60);
      if (r.error) { if (tabla === 'radar_hist') break; throw new Error('Radar: ' + msjError(r.error)); }
      const filas = (r.data || []) as unknown as { fecha: string; preps: Record<string, [number, number]> | null }[];
      for (const f of filas) R.set(f.fecha, radarDia(f.preps));   // si un día está en las dos tablas, gana radar_dias (se lee después)
      if (filas.length < 60) break;
      ultimo = filas[filas.length - 1].fecha;
    }
  }
  return R;
}
const addDia = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/**
 * Preparadores: lo preparado por tipo de pedido, cada preparador (preparado, negado, meta) y el mejor de cada zona,
 * por día, semana o mes. Lee prod_ordenes y el Radar (solo lectura) con las reglas de Productividad.
 */
import '../app/radar.css';
import '../app/estilos.css';
import '../productividad/prod.css';
import './prep.css';
import { Productividad } from '../core/productividad/calculo';
import { semana, type Persona } from '../core/productividad/listado';
import { Preparadores, TIPOS, type Tipo, type FilaPrep, type Mejor, type FilaGrupo, type RadarDia } from '../core/productividad/preparadores';
import type { Orden } from '../core/productividad/parseo';
import { barrasApiladas } from '../app/ui/graficos';
import { aviso } from '../app/ui/avisos';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DI = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const n0 = (v: number | null | undefined) => (v == null || isNaN(v) ? '–' : Math.round(v).toLocaleString('es'));
const n1 = (v: number | null | undefined) => (v == null || isNaN(v) ? '–' : v.toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const pct = (v: number | null | undefined) => (v == null || isNaN(v) ? '–' : n1(v) + ' %');
const addD = (d: string, k: number) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + k); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const fd = (d: string) => DI[new Date(d + 'T12:00:00').getDay()] + ' ' + +d.slice(8) + ' ' + MES[+d.slice(5, 7) - 1];
const COLOR: Record<Tipo, string> = { exi: '#1E3A6E', ven: '#E0262B', b2b: '#1A1A1A', rot: '#5B7BB0', otr: '#A3A5A8' };

type Modo = 'd' | 'w' | 'm';
const S = { modo: 'd' as Modo, key: '', sk: 'pctMeta', asc: false };
let R: Preparadores;
let todos: string[] = [];   // días con datos

/* ---------------- períodos ---------------- */
const lunes = (d: string) => { const w = new Date(d + 'T12:00:00').getDay(); return addD(d, -((w + 6) % 7)); };
const claveDe = (d: string, m: Modo) => (m === 'd' ? d : m === 'w' ? lunes(d) : d.slice(0, 7));
function rango(key: string, m: Modo): [string, string] {
  if (m === 'd') return [key, key];
  if (m === 'w') return [key, addD(key, 6)];
  const [y, mm] = key.split('-').map(Number), fin = new Date(y, mm, 0).getDate();
  return [key + '-01', key + '-' + String(fin).padStart(2, '0')];
}
function nombre(key: string, m: Modo) {
  if (m === 'd') return fd(key) + ' ' + key.slice(0, 4);
  if (m === 'w') { const f = addD(key, 6); return 'Semana ' + +semana(key).slice(5) + ' · ' + +key.slice(8) + ' ' + MES[+key.slice(5, 7) - 1] + ' al ' + +f.slice(8) + ' ' + MES[+f.slice(5, 7) - 1]; }
  return MESL[+key.slice(5) - 1] + ' ' + key.slice(0, 4);
}
const periodos = (m: Modo) => [...new Set(todos.map((d) => claveDe(d, m)))].sort().reverse();

function llenarPeriodos() {
  const L = periodos(S.modo), sel = $('perSel') as HTMLSelectElement;
  if (!L.includes(S.key)) S.key = L[0] || '';
  sel.innerHTML = L.map((k) => `<option value="${k}"${k === S.key ? ' selected' : ''}>${esc(nombre(k, S.modo))}</option>`).join('');
  document.querySelectorAll<HTMLElement>('#modoSeg button').forEach((b) => b.classList.toggle('active', b.dataset.m === S.modo));
}

/* ---------------- pantalla ---------------- */
interface Vista { d1: string; d2: string; tipos: Record<Tipo, number>; total: number; dias: string[]; serie: Record<Tipo, number[]>; prep: number; neg: number; filas: FilaPrep[]; mejores: Mejor[]; parcial: boolean }
function vista(): Vista {
  const [d1, d2] = rango(S.key, S.modo), hoy = todos[todos.length - 1];
  const T = R.porTipo(d1, d2), tipos = { exi: 0, ven: 0, b2b: 0, rot: 0, otr: 0 } as Record<Tipo, number>;
  for (const r of T.values()) for (const [t] of TIPOS) tipos[t] += r[t];
  // histórico: en Día, los 30 días que terminan en el día elegido; en Semana y Mes, los días del período
  const h1 = S.modo === 'd' ? addD(d1, -29) : d1, H = R.porTipo(h1, d2), dias: string[] = [];
  for (let d = h1; d <= d2; d = addD(d, 1)) if (H.has(d)) dias.push(d);
  const serie = Object.fromEntries(TIPOS.map(([t]) => [t, dias.map((d) => H.get(d)![t])])) as Record<Tipo, number[]>;
  const L = R.lineas(d1, d2);
  return { d1, d2, tipos, total: Object.values(tipos).reduce((a, b) => a + b, 0), dias, serie, prep: L.prep, neg: L.neg, filas: R.personas(d1, d2), mejores: R.mejores(d1, d2), parcial: d2 >= hoy };
}

function kpi(lbl: string, val: string, foot: string, cls = '') { return `<div class="kpi${cls ? ' ' + cls : ''}"><div class="lbl">${lbl}</div><div class="val tabular">${val}</div><div class="foot">${foot}</div></div>`; }
const GRUPO: Record<string, string> = { 'Ventas en Linea': 'Ventas en línea', 'Ventas Corporativas': 'B2B (ventas corporativas)' };
const gn = (g: string) => GRUPO[g] || g;
const quien = (f: FilaGrupo | null, txt: (f: FilaGrupo) => string) => (f ? `<b>${esc(f.nombre)}</b><small>${txt(f)}</small>` : '<span class="pr-na">—</span>');

const COLS: [keyof FilaPrep | 'n', string, string, string?][] = [
  ['nombre', 'Preparador', 'l'], ['grupo', 'Grupo', 'l'], ['zona', 'Zona principal', 'l', 'Donde preparó más SKUs (órdenes válidas)'],
  ['skus', 'SKUs preparados', '', 'Todas sus órdenes del período'], ['hrs', 'Horas', '', 'Horas de órdenes válidas, sin traslape'], ['rate', 'SKUs por hora', ''],
  ['pctMeta', '% de la meta', '', 'Σ(SKUs ÷ meta de la orden) ÷ horas'], ['cumple', 'Meta', ''],
  ['prep', 'Líneas preparadas', '', 'Radar'], ['neg', 'Líneas negadas', '', 'Radar'], ['pctNeg', '% negadas', '', 'Negadas ÷ (preparadas + negadas)'],
];
function ordenar(F: FilaPrep[]) {
  const k = S.sk as keyof FilaPrep, s = S.asc ? 1 : -1;
  return F.slice().sort((a, b) => {
    const x = a[k], y = b[k];
    if (typeof x === 'string' || typeof y === 'string') return s * String(x ?? '').localeCompare(String(y ?? ''), 'es');
    const xv = x == null ? -Infinity : Number(x), yv = y == null ? -Infinity : Number(y);
    return s * (xv - yv) || a.nombre.localeCompare(b.nombre, 'es');
  });
}

let V: Vista;
function render() {
  if (!S.key) { $('kp').innerHTML = ''; $('tb').innerHTML = '<tr><td class="empty">Sin datos.</td></tr>'; return; }
  V = vista();
  $('perTxt').textContent = V.parcial ? 'Período en curso: datos hasta la última carga' : '';
  const sol = V.prep + V.neg;
  $('kp').innerHTML = kpi('SKUs preparados', n0(V.total), TIPOS.filter(([t]) => t === 'otr').map(([t, l]) => l + ': ' + n0(V.tipos[t])).join(''), 'pr-tot') +
    TIPOS.filter(([t]) => t !== 'otr').map(([t, l]) => kpi(l, n0(V.tipos[t]), V.total ? pct(V.tipos[t] / V.total * 100) + ' del total' : '')).join('') +
    kpi('Líneas solicitadas', n0(sol), `${n0(V.prep)} preparadas (${pct(sol ? V.prep / sol * 100 : null)}) · ${n0(V.neg)} negadas`, 'pr-lin');
  $('hsub').textContent = (S.modo === 'd' ? 'Últimos 30 días hasta el ' + fd(V.d2) : nombre(S.key, S.modo)) + ' · SKUs de todas las órdenes del día';
  $('hleg').innerHTML = TIPOS.map(([t, l]) => `<span><i style="background:${COLOR[t]}"></i>${l}</span>`).join('');
  barrasApiladas($('hist'), V.dias, TIPOS.map(([t, l]) => ({ name: l, color: COLOR[t], vals: V.serie[t] })), { unit: 'SKUs', noTrend: true, sel: S.modo === 'd' ? V.d2 : null, h: 280,
    onClick: (i) => { S.modo = 'd'; S.key = V.dias[i]; llenarPeriodos(); render(); } });
  $('tbM').innerHTML = V.mejores.map((m) => `<tr><td class="l">${esc(gn(m.grupo))}</td><td>${n0(m.meta)}</td>` +
    `<td class="l">${quien(m.pctMeta, (f) => pct(f.pctMeta) + ' · ' + n1(f.rate) + ' SKUs/h')}</td>` +
    `<td class="l">${quien(m.skus, (f) => n0(f.skus) + ' SKUs · ' + n1(f.rate) + ' SKUs/h')}</td>` +
    `<td class="l">${m.negados ? quien(m.negados, (f) => pct(f.pctNeg) + ' negadas · ' + pct(f.pctMeta) + ' de la meta') : m.pctMeta ? '<span class="pr-na">Nadie cumplió la meta</span>' : '<span class="pr-na">—</span>'}</td></tr>`).join('') ||
    '<tr><td colspan="5" class="empty">Sin órdenes válidas en el período.</td></tr>';
  const F = ordenar(V.filas.filter((f) => f.skus > 0 || f.prep + f.neg > 0));
  $('tS').textContent = `${F.length} preparadores · ${F.filter((f) => f.cumple).length} cumplieron la meta`;
  $('th').innerHTML = COLS.map(([k, l, c, t]) => `<th class="${c}" data-k="${k}"${t ? ` title="${esc(t)}"` : ''}>${l}${S.sk === k ? (S.asc ? ' ▲' : ' ▼') : ''}</th>`).join('');
  $('th').querySelectorAll<HTMLElement>('th').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k!; S.asc = S.sk === k ? !S.asc : ['nombre', 'grupo', 'zona'].includes(k); S.sk = k; render(); }));
  $('tb').innerHTML = F.map((f) => `<tr><td class="l">${esc(f.nombre)}</td><td class="l">${esc(f.grupo)}</td><td class="l">${esc(gn(f.zona))}</td><td>${n0(f.skus)}</td><td>${n1(f.hrs || null)}</td><td>${n1(f.rate)}</td>` +
    `<td>${f.pctMeta == null ? '–' : `<b class="pill ${f.pctMeta >= 100 ? 'g' : f.pctMeta >= 80 ? 'y' : 'r'}">${pct(f.pctMeta)}</b>`}</td><td>${f.cumple == null ? '–' : f.cumple ? '✓' : '✗'}</td>` +
    `<td>${n0(f.prep)}</td><td>${n0(f.neg)}</td><td>${pct(f.pctNeg)}</td></tr>`).join('') || `<tr><td colspan="${COLS.length}" class="empty">Sin datos en el período.</td></tr>`;
}

/* ---------------- PowerPoint ---------------- */
async function powerpoint() {
  if (!V) return;
  const b = $('pptBtn') as HTMLButtonElement; b.disabled = true; b.textContent = 'Armando…';
  try {
    const { default: PptxGenJS } = await import('pptxgenjs');
    const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; // 13.33 × 7.5 in
    const FONT = 'Calibri', INK = '1A1A1A', MUT = '6D6E70', RED = 'E0262B';
    type Lam = ReturnType<InstanceType<typeof PptxGenJS>['addSlide']>;
    const c = (t: string) => ({ text: t });
    const titulo = (s: Lam, t: string, sub: string) => {
      s.background = { color: 'FFFFFF' };
      s.addShape(p.ShapeType.rect, { x: 0.5, y: 0.35, w: 12.33, h: 0.05, fill: { color: RED }, line: { color: RED } });
      s.addText(t, { x: 0.5, y: 0.45, w: 12.33, h: 0.55, fontFace: FONT, fontSize: 24, bold: true, color: INK });
      s.addText(sub, { x: 0.5, y: 0.98, w: 12.33, h: 0.35, fontFace: FONT, fontSize: 12, color: MUT });
    };
    const per = nombre(S.key, S.modo) + (V.parcial ? ' (hasta la última carga)' : '');
    // 1. Resumen
    let s = p.addSlide(); titulo(s, 'Preparación · ' + per, 'SKUs preparados por tipo de pedido y líneas solicitadas del período');
    const cards: [string, string, string][] = [['SKUs preparados', n0(V.total), 'Otros: ' + n0(V.tipos.otr)], ...TIPOS.filter(([t]) => t !== 'otr').map(([t, l]) => [l, n0(V.tipos[t]), V.total ? pct(V.tipos[t] / V.total * 100) + ' del total' : ''] as [string, string, string])];
    cards.forEach(([l, v, f], i) => {
      const x = 0.5 + i * 2.5;
      s.addShape(p.ShapeType.rect, { x, y: 1.6, w: 2.3, h: 1.5, fill: { color: 'FFFFFF' }, line: { color: 'E3E6EA' } });
      s.addText([{ text: l.toUpperCase(), options: { fontSize: 10, color: MUT, breakLine: true } }, { text: v, options: { fontSize: 26, bold: true, color: INK, breakLine: true } }, { text: f, options: { fontSize: 10, color: MUT } }],
        { x: x + 0.12, y: 1.65, w: 2.1, h: 1.4, fontFace: FONT, valign: 'top' });
    });
    const sol = V.prep + V.neg;
    s.addTable([[{ text: 'Líneas solicitadas', options: { bold: true } }, { text: 'Preparadas', options: { bold: true } }, { text: 'Negadas', options: { bold: true } }],
      [c(n0(sol)), c(`${n0(V.prep)} (${pct(sol ? V.prep / sol * 100 : null)})`), c(`${n0(V.neg)} (${pct(sol ? V.neg / sol * 100 : null)})`)]],
    { x: 0.5, y: 3.5, w: 7.2, fontFace: FONT, fontSize: 14, color: INK, border: { type: 'solid', color: 'E3E6EA', pt: 1 }, align: 'center' });
    s.addText('Líneas del Radar (Rpt_OrdenesPreparacion). Solicitadas = preparadas + negadas.', { x: 0.5, y: 4.5, w: 12, h: 0.3, fontFace: FONT, fontSize: 10, color: MUT });
    // 2. Histórico
    if (V.dias.length) {
      s = p.addSlide(); titulo(s, 'SKUs preparados por día y tipo de pedido', S.modo === 'd' ? 'Últimos 30 días hasta el ' + fd(V.d2) : per);
      s.addChart(p.ChartType.bar, TIPOS.map(([t, l]) => ({ name: l, labels: V.dias.map((d) => +d.slice(8) + ' ' + MES[+d.slice(5, 7) - 1]), values: V.serie[t] })),
        { x: 0.5, y: 1.45, w: 12.33, h: 5.6, barGrouping: 'stacked', valAxisMinVal: 0, chartColors: TIPOS.map(([t]) => COLOR[t].slice(1)), showLegend: true, legendPos: 'b', legendFontSize: 11,
          catAxisLabelFontSize: 9, valAxisLabelFontSize: 9, valGridLine: { color: 'EEF0F2', size: 0.5 }, catGridLine: { style: 'none' }, catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT, legendFontFace: FONT });
    }
    // 3. Mejores por zona
    const H = (t: string) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: INK } } });
    const cel = (f: FilaGrupo | null, t: (f: FilaGrupo) => string) => (f ? f.nombre + '\n' + t(f) : '—');
    const mej = V.mejores;
    for (let i = 0; i < Math.max(1, mej.length); i += 9) {
      s = p.addSlide(); titulo(s, 'El mejor de cada zona · ' + per, 'Con 3 órdenes válidas o más en la zona · % de la meta = SKUs por hora ÷ meta de la zona');
      s.addTable([[H('Zona'), H('Meta'), H('Mayor % de la meta'), H('Más SKUs preparados'), H('Cumplió la meta con menos negadas')],
        ...mej.slice(i, i + 9).map((m) => [c(gn(m.grupo)), c(n0(m.meta)), c(cel(m.pctMeta, (f) => pct(f.pctMeta) + ' · ' + n1(f.rate) + ' SKUs/h')), c(cel(m.skus, (f) => n0(f.skus) + ' SKUs')),
          c(m.negados ? cel(m.negados, (f) => pct(f.pctNeg) + ' negadas · ' + pct(f.pctMeta) + ' de la meta') : m.pctMeta ? 'Nadie cumplió la meta' : '—')])],
      { x: 0.5, y: 1.45, w: 12.33, colW: [1.8, 0.8, 3.25, 3.0, 3.48], fontFace: FONT, fontSize: 10, color: INK, border: { type: 'solid', color: 'E3E6EA', pt: 1 }, valign: 'middle' });
    }
    // 4. Detalle por preparador (16 por lámina)
    const F = ordenar(V.filas.filter((f) => f.skus > 0 || f.prep + f.neg > 0));
    for (let i = 0; i < F.length; i += 16) {
      s = p.addSlide(); titulo(s, 'Detalle por preparador · ' + per, `${F.length} preparadores · ${F.filter((f) => f.cumple).length} cumplieron la meta` + (F.length > 16 ? ` · ${i / 16 + 1} de ${Math.ceil(F.length / 16)}` : ''));
      s.addTable([[H('Preparador'), H('Zona principal'), H('SKUs preparados'), H('SKUs por hora'), H('% de la meta'), H('Meta'), H('Líneas preparadas'), H('Negadas'), H('% negadas')],
        ...F.slice(i, i + 16).map((f) => [c(f.nombre), c(gn(f.zona)), c(n0(f.skus)), c(n1(f.rate)),
          { text: pct(f.pctMeta), options: { color: f.pctMeta == null ? INK : f.pctMeta >= 100 ? '1E3A6E' : f.pctMeta >= 80 ? '8A6410' : 'A63428', bold: true } },
          c(f.cumple == null ? '–' : f.cumple ? 'Sí' : 'No'), c(n0(f.prep)), c(n0(f.neg)), c(pct(f.pctNeg))])],
      { x: 0.5, y: 1.45, w: 12.33, colW: [3.4, 1.6, 1.15, 1.05, 1.05, 0.6, 1.25, 1.0, 1.23], fontFace: FONT, fontSize: 9.5, color: INK, border: { type: 'solid', color: 'E3E6EA', pt: 1 }, rowH: 0.3 });
    }
    await p.writeFile({ fileName: 'Preparadores_' + S.key + '.pptx' });
  } catch (e) { console.error(e); aviso('err', 'No se pudo armar el PowerPoint: ' + ((e as Error)?.message || e)); }
  finally { b.disabled = false; b.textContent = 'Descargar PowerPoint'; }
}

/* ---------------- arranque ---------------- */
function montar(ordenes: Orden[], extra: Persona[], radar: Map<string, RadarDia>) {
  R = new Preparadores(new Productividad(ordenes, extra), radar);
  todos = [...new Set([...R.P.dias(), ...radar.keys()])].sort();
  S.key = todos[todos.length - 1] || '';
  llenarPeriodos(); render();
  document.querySelectorAll<HTMLElement>('#modoSeg button').forEach((b) => b.addEventListener('click', () => {
    const m = b.dataset.m as Modo; if (m === S.modo) return;
    const [d1] = rango(S.key, S.modo); S.modo = m; S.key = claveDe(S.modo === 'd' ? todos.filter((d) => d >= d1)[0] || d1 : d1, m); llenarPeriodos(); render();
  }));
  ($('perSel') as HTMLSelectElement).addEventListener('change', (e) => { S.key = (e.target as HTMLSelectElement).value; render(); });
  const mover = (k: number) => { const L = periodos(S.modo), i = L.indexOf(S.key) - k; if (i >= 0 && i < L.length) { S.key = L[i]; llenarPeriodos(); render(); } };
  $('prevBtn').addEventListener('click', () => mover(-1)); $('nextBtn').addEventListener('click', () => mover(1));
  $('pptBtn').addEventListener('click', powerpoint);
  let t = 0; addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(render, 200); });
  document.body.classList.remove('esq');
}

async function arrancar() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('prueba')) {   // solo en desarrollo, con datos locales (no se publican)
    const { radarDia } = await import('../core/productividad/preparadores');
    const J = await (await fetch(import.meta.env.BASE_URL + 'tests/fixtures/preparadores.local.json')).json();
    montar(J.ordenes, J.extra || [], new Map(Object.entries(J.radar).map(([d, p]) => [d, radarDia(p as Record<string, [number, number]>)])));
    return;
  }
  const [{ crearCliente, iniciarSesion, cargando, quitarPantalla }, { BaseProductividad }, { leerRadarPreps }] = await Promise.all([import('../app/sesion'), import('../nube/productividad'), import('../nube/radarPreps')]);
  const sb = crearCliente();
  await iniciarSesion(sb, async (s) => {
    const base = new BaseProductividad(sb);
    const d = new Date(); d.setMonth(d.getMonth() - 3); d.setDate(1);
    const desde = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
    quitarPantalla();
    const [ordenes, extra, radar] = await Promise.all([base.leerOrdenes(desde, (p) => cargando('Cargando órdenes… ' + p + '%')), base.leerPersonal(), leerRadarPreps(sb, desde)]);
    montar(ordenes, extra, radar);
    $('sub').textContent = 'Desde el ' + +desde.slice(8) + ' ' + MES[+desde.slice(5, 7) - 1] + ' ' + desde.slice(0, 4);
    $('nbUser').textContent = s.user?.email || '';
    $('salir').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
  });
}
arrancar().catch((e) => { console.error(e); aviso('err', 'No se pudo abrir: ' + ((e as Error)?.message || 'error'), 30000); });

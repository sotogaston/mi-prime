import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname, extname, normalize } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { cargarLogica } from './cargar-logica.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const salida = new AsyncLocalStorage();       // lo que dice cada sección, junto y en orden
const decir = t => { const b = salida.getStore(); b ? b.push(t) : console.log(t); };
const ok  = (n, c) => { c ? (pass++, decir('  PASS ' + n)) : (fail++, decir('  FAIL ' + n)); };
/* Las secciones que arman su propio escenario no dependen entre sí: corren de a seis. */
const secciones = [];
const seccion = (titulo, fn) => secciones.push({ titulo, fn });
async function correrSecciones(aLaVez = 6){
  const cola = secciones.map(s => ({ ...s, texto: [] })), hechas = new Map();
  let i = 0, mostradas = 0;
  const mostrar = () => { while (hechas.has(mostradas)) { const s = cola[mostradas++]; console.log('\n' + s.titulo); s.texto.forEach(t => console.log(t)); } };
  await Promise.all(Array.from({ length: aLaVez }, async () => {
    while (i < cola.length) {
      const n = i++, s = cola[n];
      await salida.run(s.texto, async () => { try { await s.fn(); } catch (e) { ok('la sección termina sin cortarse: ' + String(e?.stack || e).slice(0, 700), false); } });
      hechas.set(n, true); mostrar();
    }
  }));
}

// Servidor estático: el service worker sólo funciona sobre http/https,
// así probamos exactamente lo que va a correr en GitHub Pages.
const MIME = { '.html':'text/html', '.js':'text/javascript', '.png':'image/png',
  '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.json':'application/json', '.woff2':'font/woff2' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = resolve(HERE, '.' + normalize(p));
  if (!file.startsWith(HERE)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const URL = `http://127.0.0.1:${PORT}/`;
const FILE_URL = pathToFileURL(resolve(HERE, 'index.html')).href;

const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
// Fecha fija: el cartel de riesgo depende del día de la semana, y la suite
// tiene que dar lo mismo corrida un domingo que un miércoles.
const HOY_FIJO = '2026-10-14';   // miércoles
await ctx.clock.setFixedTime(new Date(HOY_FIJO + 'T12:00:00'));
const page = await ctx.newPage();

const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

await page.goto(URL);
await page.waitForTimeout(300);

console.log('\n== 1. Carga y pantalla Hoy ==');
ok('sin errores de consola: ' + JSON.stringify(errors), errors.length === 0);
ok('7 hábitos renderizados', (await page.locator('.hab').count()) === 7);
ok('nav con 5 pestañas: Hoy, Año, Pasos, Comida y Más', (await page.locator('nav button').allInnerTexts()).map(t => t.trim()).join() === 'Hoy,Año,Pasos,Comida,Más');
ok('el arco dice la fecha, el día del año y 0 de 7', /Miércoles 14 de octubre\s*Día 287 de 365/.test(await page.locator('.cielo h1').innerText())
  && await page.locator('.arco').getAttribute('aria-label') === '0 de 7 hábitos hechos');

console.log('\n== 2. Marcado rápido (1 toque = verde) ==');
const hid0 = await page.evaluate(() => window.__prime.S.habits[0].id);
const dot0 = page.locator(`.dot[data-h="${hid0}"]`), nombre0 = page.locator(`.hab .cuerpo[data-h="${hid0}"]`);
const tiene = (l, c) => l.evaluate((e, x) => e.classList.contains(x), c);
await dot0.click();
await page.waitForTimeout(120);
ok('el hábito queda verde', await tiene(dot0, 's-green'));
ok('el arco cuenta 1 de 7', await page.locator('.arco').getAttribute('aria-label') === '1 de 7 hábitos hechos' && await page.locator('.arco .n').textContent() === '1');
await dot0.click();
await page.waitForTimeout(120);
ok('segundo toque desmarca', !(await tiene(dot0, 's-green')));

console.log('\n== 3. Selector de estado (tocando el nombre) ==');
await nombre0.click();
await page.waitForTimeout(150);
ok('se abre la hoja con 4 opciones', (await page.locator('.opt').count()) === 4);
await page.locator('.opt').nth(2).click();          // azul
await page.waitForTimeout(150);
ok('queda azul', await tiene(dot0, 's-blue'));

console.log('\n== 4. Regla: no dos amarillos seguidos ==');
await page.evaluate(() => {
  const P = window.__prime, S = P.S;
  const h = S.habits[0].id;
  const d = new Date(); d.setDate(d.getDate() - 1);
  const y = P.iso(d);
  S.marks[y] = Object.assign(S.marks[y] || {}, { [h]: 'yellow' });
  P.save(); P.render();
});
await page.waitForTimeout(150);
ok('el aviso está en la fila del hábito, y solo en esa', (await page.locator('.hab .warn').count()) === 1 && (await nombre0.locator('.warn').count()) === 1);
ok('dice "Ayer" cuando fue ayer', (await nombre0.locator('.warn').innerText()) === 'Ayer quedó en amarillo: hoy no lo saltees');
ok('prevIsYellow = true', await page.evaluate(() => window.__prime.prevIsYellow(window.__prime.iso(new Date()), window.__prime.S.habits[0].id)));

// intentar marcar amarillo hoy -> debe pedir confirmación
await nombre0.click();
await page.waitForTimeout(150);
await page.locator('.opt').nth(1).click();          // amarillo
await page.waitForTimeout(150);
ok('pide confirmación antes del 2º amarillo', (await page.locator('.sheet').innerText()).includes('romper la regla'));
await page.locator('[data-x="c"]').click();          // cancelar
await page.waitForTimeout(120);
ok('cancelar NO marca amarillo', await page.evaluate(() => {
  const P = window.__prime; return !P.S.marks[P.iso(new Date())] || P.S.marks[P.iso(new Date())][P.S.habits[0].id] !== 'yellow';
}));

await nombre0.click();
await page.waitForTimeout(150);
await page.locator('.opt').nth(1).click();
await page.waitForTimeout(150);
await page.locator('[data-x="o"]').click();          // confirmar
await page.waitForTimeout(150);
ok('confirmar sí marca amarillo', await tiene(dot0, 's-yellow'));

console.log('\n== 5. Racha ==');
const st = await page.evaluate(() => {
  const P = window.__prime, S = P.S, h = S.habits[1].id;
  const d0 = new Date();
  for (let i = 0; i < 5; i++) {
    const d = new Date(d0); d.setDate(d.getDate() - i);
    (S.marks[P.iso(d)] ||= {})[h] = 'green';
  }
  // el 6º día atrás en azul no debe cortar
  const d6 = new Date(d0); d6.setDate(d6.getDate() - 5);
  (S.marks[P.iso(d6)] ||= {})[h] = 'blue';
  const d7 = new Date(d0); d7.setDate(d7.getDate() - 6);
  (S.marks[P.iso(d7)] ||= {})[h] = 'green';
  P.save();
  return P.streak(h);
});
ok('racha cuenta 6 verdes saltando el azul (obtuvo ' + st + ')', st === 6);

const st2 = await page.evaluate(() => {
  const P = window.__prime, S = P.S, h = S.habits[2].id;
  const d = new Date(); d.setDate(d.getDate() - 1);
  (S.marks[P.iso(d)] ||= {})[h] = 'yellow';
  return P.streak(h);
});
ok('amarillo corta la racha (obtuvo ' + st2 + ')', st2 === 0);

console.log('\n== 6. Cierre automático del día ==');
const auto = await page.evaluate(() => {
  const P = window.__prime;
  // reset limpio, creado hace 8 días, sin marcas
  const S = P.seed();
  const start = new Date(); start.setDate(start.getDate() - 8);
  S.createdAt = P.iso(start);
  S.settings.lastClosed = null;
  P.S = S;
  P.autoCloseDays();
  const res = { weekend: [], weekday: [] };
  for (let i = 1; i <= 8; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const ds = P.iso(d), h = S.habits[0].id;
    (P.esLibre(ds) ? res.weekend : res.weekday).push({ leido: P.getMark(ds, h), guardado: P.S.marks[ds][h] });
  }
  const today = P.iso(new Date());
  res.todayUntouched = !P.S.marks[today];
  return res;
});
ok('finde o feriado sin marcar -> azul', auto.weekend.length > 0 && auto.weekend.every(v => v.leido === 'blue'));
ok('día de semana sin abrir -> sin dato (guardado como amarillo del cierre automático)',
  auto.weekday.length > 0 && auto.weekday.every(v => v.leido === 'nodata' && v.guardado === 'yellow'));
ok('hoy no se auto-cierra', auto.todayUntouched);

console.log('\n== 7. El año: anillo, rueda del mes y hábito por hábito ==');
await page.locator('nav button[data-tab="anio"]').click();
await page.waitForTimeout(250);
const cells = await page.locator('.wheelwrap .cell').count();
const dim = await page.evaluate(() => new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate());
ok(`celdas = días(${dim}) x hábitos(7) = ${dim * 7} (obtuvo ${cells})`, cells === dim * 7);
ok('rueda tiene % en el centro', (await page.locator('.wheelwrap svg').evaluate(e => e.textContent)).includes('%'));
ok('el anillo dice en qué día del año estás', /Día 287\s*de 365/.test(await page.locator('.anillo').evaluate(e => [...e.querySelectorAll('.n,.de')].map(t => t.textContent).join(' '))));
ok('con un solo año no hay selector', await page.locator('.anios').count() === 0);
await page.locator('.wheelwrap .cell').nth(20).click();
await page.waitForTimeout(150);
ok('tocar celda abre el selector', (await page.locator('.opt').count()) === 4);
await page.locator('.opt').first().click();
await page.waitForTimeout(200);
ok('la celda cambió a verde', await page.evaluate(() => {
  const P = window.__prime;
  return Object.values(P.S.marks).some(day => Object.values(day).includes('green'));
}));

console.log('\n== 8. Hábito por hábito ==');
ok('una tira por hábito, con un casillero por día', (await page.locator('.hilo').count()) === 7 && (await page.locator('.hilo').first().locator('.hilo-c > *').count()) === dim);
ok('los días que no llegaron no se tocan: 14 botones en octubre', (await page.locator('.hilo').first().locator('.cell').count()) === 14);
ok('cada tira cuenta los días hechos', /\d+ días?$/.test((await page.locator('.hilo-t').first().innerText()).trim()));

console.log('\n== 9. Más: hábitos, aspecto; y las listas del año ==');
await page.locator('[data-act="verLista"][data-k="less"]').click();
await page.locator('#lista').fill('Usar el celu\n\n  Enojarme  ');
await page.locator('.sheet [data-x="o"]').click(); await page.waitForTimeout(150);
ok('"Hacer menos" se edita de una, sin renglones vacíos', (await page.evaluate(() => window.__prime.S.doLess.join('|'))) === 'Usar el celu|Enojarme'
  && (await page.locator('.etq').nth(1).innerText()).includes('Enojarme'));
await page.locator('nav button[data-tab="mas"]').click();
await page.waitForTimeout(250);
await page.fill('#newHabit', 'Tomar agua');
await page.locator('[data-act="addH"]').click();
await page.waitForTimeout(200);
ok('se agregó el hábito', (await page.locator('#app').innerText()).includes('Tomar agua') && (await page.locator('[data-act="editH"]').count()) === 8);
await page.locator('[data-act="tema"][data-v="dark"]').click();
ok('tema oscuro a mano', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await page.locator('[data-act="tema"][data-v="dark"]').getAttribute('aria-pressed') === 'true');
await page.locator('[data-act="tema"][data-v="auto"]').click();
await page.locator('[data-act="tex"]').click();
await page.waitForTimeout(200);
ok('switch de texturas activado', (await page.locator('[data-act="tex"]').getAttribute('aria-checked')) === 'true');
await page.locator('[data-act="editH"]', { hasText: 'Tomar agua' }).click();
await page.locator('.sheet [data-x="b"]').click(); await page.waitForTimeout(100);
ok('borrar un hábito pide confirmación', /historial/.test(await page.locator('.sheet').innerText()));
await page.locator('.sheet [data-x="c"]').click();

console.log('\n== 10. Persistencia ==');
await page.reload();
await page.waitForTimeout(400);
ok('el hábito nuevo sobrevive al reload', (await page.locator('.hab').count()) === 8);
ok('sin errores tras reload: ' + JSON.stringify(errors.slice(-3)), errors.length === 0);

console.log('\n== 11. PWA: manifest, íconos y service worker ==');
const mf = await page.evaluate(async () => {
  const link = document.querySelector('link[rel=manifest]');
  if (!link) return null;
  return await (await fetch(link.href)).json();
});
ok('manifest enlazado y válido', !!mf);
ok('display standalone', mf?.display === 'standalone');
ok('start_url y scope relativos (sirve en subcarpeta de GitHub Pages)', mf?.start_url === './' && mf?.scope === './');
ok('3 íconos declarados, uno maskable', mf?.icons?.length === 3 && mf.icons.some(i => i.purpose === 'maskable'));
for (const i of (mf?.icons || [])) {
  const st = await page.evaluate(u => fetch(u).then(r => r.status), new global.URL(i.src, URL).href);
  ok('ícono existe: ' + i.src, st === 200);
}
const swReady = await page.evaluate(() => navigator.serviceWorker.ready.then(r => !!r.active).catch(() => false));
ok('service worker activo', swReady);
const enCache = await page.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); return (await c.keys()).map(r => new URL(r.url).pathname); });
ok('la app y sus letras quedan guardadas para abrir sin conexión', ['/index.html', '/vendor/gabarito.woff2', '/vendor/onest.woff2'].every(x => enCache.includes(x)));

console.log('\n== 12. Funciona sin conexión ==');
await ctx.setOffline(true);
await page.reload();
await page.waitForTimeout(600);
ok('la app carga offline', (await page.locator('.hab').count()) > 0);
ok('los datos siguen ahí offline', (await page.locator('#app').innerText()).includes('Tomar agua') && await page.evaluate(() => document.fonts.load('16px Gabarito').then(f => f.length > 0)));
await ctx.setOffline(false);

console.log('\n== 13. Sigue andando con doble clic (file://) ==');
const local = await ctx.newPage();
const localErr = [];
local.on('pageerror', e => localErr.push(String(e)));
await local.goto(FILE_URL);
await local.waitForTimeout(400);
ok('renderiza abierta desde el disco', (await local.locator('.hab').count()) === 7);
ok('sin errores por el service worker ausente: ' + JSON.stringify(localErr), localErr.length === 0);
await local.close();

// ---------------------------------------------------------------------------
// Escenarios aislados: cada uno en su propio contexto (localStorage y reloj
// propios), con un estado armado a mano y una fecha fija.
const estado = ({ marks = {}, createdAt = '2026-09-01', lastClosed = '2026-10-13', habits } = {}) => ({
  version: 2, createdAt,
  habits: habits || [{ id: 'hA', name: 'Leer', order: 0 }, { id: 'hB', name: 'Meditar', order: 1 }],
  marks, autoClosed: {}, values: {}, notes: {}, doLess: [], doMore: [],
  settings: { lastClosed, texture: false, theme: 'auto' }
});
async function abrirEn(fecha, st){
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c.clock.setFixedTime(new Date(fecha + 'T12:00:00'));
  await c.addInitScript(s => localStorage.setItem('miPrime.v1', s), JSON.stringify(st));
  const p = await c.newPage();
  p.setDefaultTimeout(5000);
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(URL);
  await p.waitForTimeout(250);
  return { p, c, errs };
}
const ir = async (p, tab) => { await p.locator(`nav button[data-tab="${tab}"]`).click(); await p.waitForTimeout(150); };
const mesEnCurso = p => p.evaluate(() => { const d = new Date(); return window.__prime.statsMes(d.getFullYear(), d.getMonth()); });
const centroRueda = p => p.locator('.wheelwrap svg .ctr').first().textContent();

seccion('== 14. Día hábil sin abrir = sin dato ==', async () => {
{
  // Creada el 01/10 y nunca abierta hasta el 14/10: el cierre automático resuelve del 1 al 13.
  // Leer: verde a mano el 13. Meditar: amarillo a mano el 08 y el 12.
  const { p, c, errs } = await abrirEn(HOY_FIJO, estado({ createdAt: '2026-10-01', lastClosed: null, marks: {
    '2026-10-08': { hB: 'yellow' }, '2026-10-12': { hB: 'yellow' }, '2026-10-13': { hA: 'green' } } }));
  const r = await p.evaluate(() => {
    const P = window.__prime, S = P.S;
    return { guardado: S.marks['2026-10-09'].hA, delRobot: (S.autoClosed['2026-10-09'] || []).includes('hA'),
             leido: P.getMark('2026-10-09', 'hA'), finde: P.getMark('2026-10-11', 'hA'), feriado: P.getMark('2026-10-12', 'hA') };
  });
  ok('se guarda como amarillo del cierre automático (sin migrar datos)', r.guardado === 'yellow' && r.delRobot);
  ok('se lee como sin dato (obtuvo ' + r.leido + ')', r.leido === 'nodata');
  ok('el fin de semana sigue en azul', r.finde === 'blue');
  ok('el feriado del 12/10 se cierra en azul, no en sin dato', r.feriado === 'blue');
  const m14 = await mesEnCurso(p);
  ok(`0 reglas rotas con 14 huecos de días hábiles (obtuvo ${m14.reglasRotas} y ${m14.sinDato})`, m14.reglasRotas === 0 && m14.sinDato === 14);
  ok('amarillo y después sin dato (ayer) no dispara el aviso', await p.locator('.hab .warn').count() === 0);
  await ir(p, 'anio');
  ok('Prime % cuenta el sin dato como no hecho: 1 verde de 17 = 6%', await centroRueda(p) === '6%');
  ok('celda sin dato en gris propio', await p.locator('.wheelwrap .cell[data-d="2026-10-09"][data-h="hA"]').getAttribute('fill') === 'var(--nodata)');
  ok('la leyenda explica el sin dato', (await p.locator('.legend').innerText()).includes('Sin dato'));
  ok('y en la tira del hábito se lee "Sin dato"', (await p.locator('.hilo .cell[data-d="2026-10-09"][data-h="hA"]').getAttribute('aria-label')) === '9: Sin dato');

  const prog = await p.evaluate(() => {
    const P = window.__prime, S = P.S;
    // 8 verdes, 4 amarillos a mano y 15 días sin dato desde el 02/09
    S.habits.push({ id: 'hG', name: 'Inglés', order: 2, goal: { unidad: 'min', piso: 15, meta: 30, sube: 5, tope: 60, desde: '2026-09-01' } });
    [...Array(8).fill('g'), ...Array(4).fill('y'), ...Array(15).fill('sd')].forEach((t, i) => {
      const ds = P.iso(new Date(2026, 8, 2 + i));
      (S.marks[ds] ||= {}).hG = t === 'g' ? 'green' : 'yellow';
      if (t === 'sd') P.markAutoClosed(S, ds, 'hG');
    });
    const avisos = P.evaluarProgresion(S, '2026-10-14');
    return { avisos: avisos.map(a => a.tipo), meta: S.habits.find(h => h.id === 'hG').goal.meta };
  });
  ok('evaluarProgresion ignora el sin dato: la meta no baja (avisos ' + JSON.stringify(prog.avisos) + ', meta ' + prog.meta + ')',
    prog.avisos.length === 0 && prog.meta === 30);

  const plan = await p.evaluate(() => {
    const P = window.__prime, S = P.S;
    S.habits.push({ id: 'hP', name: 'Caminar seguido', order: 3, auto: { source: 'steps', threshold: 6000, near: 0.9 } });
    (S.marks['2026-10-13'] ||= {}).hP = 'yellow';
    P.markAutoClosed(S, '2026-10-13', 'hP');
    return P.planStepImport(S, { '2026-10-13': 2000 }, '2026-10-14').map(x => x.action + ':' + x.to);
  });
  ok('el import de pasos puede convertir un sin dato en amarillo real (' + plan.join() + ')', plan.join() === 'proponer:yellow');
  ok('sin errores de consola: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
});

seccion('== 15. Reglas rotas: una sola definición, cruza el mes ==', async () => {
{
  // Leer: amarillo el 30/09 y el 01/10 (rompe la regla cruzando el mes).
  // Meditar: amarillo el 06 y el 07/10 (rompe la regla dentro del mes).
  const { p, c } = await abrirEn(HOY_FIJO, estado({ marks: {
    '2026-09-30': { hA: 'yellow' }, '2026-10-01': { hA: 'yellow' },
    '2026-10-06': { hB: 'yellow' }, '2026-10-07': { hB: 'yellow' } } }));
  const r = await mesEnCurso(p);
  ok(`octubre cuenta 2: la que viene de septiembre y la de adentro (obtuvo ${r.reglasRotas})`, r.reglasRotas === 2);
  await ir(p, 'anio'); await p.locator('[data-act="prevM"]').click(); await p.waitForTimeout(120);
  ok('el mes se recorre: septiembre', (await p.locator('.mnav b').innerText()).toLowerCase() === 'septiembre');
  ok('y antes de empezar no hay más', await p.locator('[data-act="prevM"]').isDisabled());
  await c.close();
}
});

seccion('== 16. El aviso después de un amarillo ==', async () => {
{
  // Sábado 17/10 con el viernes en amarillo: lo que no se marque hoy queda azul.
  const { p, c } = await abrirEn('2026-10-17', estado({ lastClosed: '2026-10-16', marks: { '2026-10-16': { hA: 'yellow' } } }));
  ok('en fin de semana no hay aviso', await p.locator('.hab .warn').count() === 0);
  await c.close();
}
{
  // Lunes 19/10: viernes amarillo, sábado y domingo azules.
  const { p, c } = await abrirEn('2026-10-19', estado({ lastClosed: '2026-10-18', marks: {
    '2026-10-16': { hA: 'yellow' }, '2026-10-17': { hA: 'blue', hB: 'blue' }, '2026-10-18': { hA: 'blue', hB: 'blue' } } }));
  const t = (await p.locator('.hab').allInnerTexts()).join(' / ');
  ok('el lunes nombra el viernes, no "ayer": ' + JSON.stringify(t), /el viernes/i.test(t) && !/ayer/i.test(t));
  await c.close();
}
{
  // Lunes con un día distinto por hábito: Leer falló el viernes, Meditar el domingo (marcado a mano).
  const { p, c } = await abrirEn('2026-10-19', estado({ lastClosed: '2026-10-18', marks: {
    '2026-10-16': { hA: 'yellow' }, '2026-10-17': { hA: 'blue', hB: 'blue' }, '2026-10-18': { hA: 'blue', hB: 'yellow' } } }));
  const t = (await p.locator('.hab').allInnerTexts()).join(' / ');
  ok('con días distintos nombra el de cada hábito: ' + JSON.stringify(t), /Leer\s+El viernes quedó/.test(t) && /Meditar\s+Ayer quedó/.test(t));
  await c.close();
}
});

seccion('== 17. Un tropiezo suelto baja el Prime pero no rompe la regla ==', async () => {
{
  // Leer: verde el 05/10 y un amarillo suelto el 06/10.
  const { p, c } = await abrirEn(HOY_FIJO, estado({ marks: { '2026-10-05': { hA: 'green' }, '2026-10-06': { hA: 'yellow' } } }));
  const r = await mesEnCurso(p);
  ok('1 tropiezo y 0 reglas rotas', r.tropiezos === 1 && r.reglasRotas === 0);
  await ir(p, 'anio');
  ok('Prime 50 %, en la rueda y en los datos del año', await centroRueda(p) === '50%' && (await p.locator('.datos b').allInnerTexts()).join() === '50 %,1,1');
  await c.close();
}
});

seccion('== 18. Importar respaldo: valida antes de guardar ==', async () => {
{
  const { p, c } = await abrirEn(HOY_FIJO, estado({ marks: { '2026-10-05': { hA: 'green' } } }));
  await ir(p, 'mas');
  const guardado = () => p.evaluate(() => localStorage.getItem('miPrime.v1'));
  const importar = async contenido => {
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.locator('[data-act="import"]').click()]);
    await fc.setFiles({ name: 'respaldo.json', mimeType: 'application/json', buffer: Buffer.from(contenido) });
    await p.waitForTimeout(250);
  };
  const antes = await guardado();
  const malos = [
    ['un objeto vacío', '{}', 'No parece un respaldo de Mi Prime'],
    ['algo que no es JSON', 'hola', 'No es un archivo JSON'],
    ['una marca con un estado inventado', JSON.stringify(estado({ marks: { '2026-10-01': { hA: 'rojo' } } })), 'Marca inválida el 2026-10-01'],
    ['un horario imposible', JSON.stringify(estado({ habits: [{ id: 'hA', name: 'Leer', order: 0, hora: '25:00' }] })), 'Hay un horario mal escrito'],
    ['un horario que no es texto', JSON.stringify(estado({ habits: [{ id: 'hA', name: 'Leer', order: 0, hora: ['07:00'] }] })), 'Hay un horario mal escrito'],
    ['un id con comillas', JSON.stringify(estado({ habits: [{ id: 'a"b', name: 'Leer', order: 0 }] })), 'Hay un hábito con un id inválido'],
  ];
  for (const [que, contenido, motivo] of malos) {
    await importar(contenido);
    const aviso = await p.evaluate(m => document.body.innerText.includes(m), motivo);
    ok(`rechaza ${que}, dice por qué y no toca los datos`, aviso && (await guardado()) === antes);
  }
  await importar(JSON.stringify({ actualizar: { ingresos: [] } }));
  ok('un archivo de finanzas avisa que ya no están en esta app, y no toca nada', await p.evaluate(() => document.body.innerText.includes('Es un archivo de finanzas, que ya no están en esta app')) && (await guardado()) === antes);
  const nuevo = JSON.stringify(estado({ habits: [{ id: 'h1', name: 'Uno', order: 0 }, { id: 'h2', name: 'Dos', order: 1 }, { id: 'h3', name: 'Tres', order: 2 }],
                                        marks: { '2026-10-02': { h1: 'green' } } }));
  await importar(nuevo);
  ok('un respaldo válido pide confirmación antes de reemplazar', (await p.locator('.sheet').innerText().catch(() => '')).includes('Reemplazar'));
  await p.locator('[data-x="c"]').click().catch(() => {}); await p.waitForTimeout(120);
  ok('cancelar deja todo como estaba', (await guardado()) === antes);
  await importar(nuevo);
  await p.locator('[data-x="o"]').click().catch(() => {}); await p.waitForTimeout(200);
  const final = await p.evaluate(() => JSON.parse(localStorage.getItem('miPrime.v1')).habits.map(h => h.name).join());
  ok('confirmar reemplaza los datos (' + final + ')', final === 'Uno,Dos,Tres');
  // Un nombre con HTML se muestra como texto, no se ejecuta
  const trampa = '"><img src=x onerror="window.__xss=1">';
  await importar(JSON.stringify(estado({ habits: [{ id: 'hX', name: trampa, order: 0 }] })));
  await p.locator('[data-x="o"]').click().catch(() => {}); await p.waitForTimeout(200);
  await ir(p, 'hoy'); await ir(p, 'anio');
  ok('un nombre con HTML no se ejecuta en Hoy ni en Año', await p.evaluate(() => window.__xss === undefined)
    && (await p.locator('.wheelwrap svg title').first().textContent()).includes('<img'));
  await c.close();
}
});

seccion('== 19. La lógica de index.html corre sola en Node ==', async () => {
{
  // Lo mismo que usa mi-prime-v2.pruebas.js: si alguien saca algo del bloque
  // @logica o le mete una dependencia del navegador, falla acá.
  const S = estado({ marks: { '2026-09-30': { hA: 'yellow' }, '2026-10-01': { hA: 'yellow' }, '2026-10-02': { hB: 'yellow' } } });
  S.autoClosed = { '2026-10-02': ['hB'] };
  let L = null, err = '';
  try { L = cargarLogica(S); } catch (e) { err = String(e); }
  ok('el bloque @logica se carga sin navegador ' + err, !!L && typeof L.stats === 'function' && L.ST?.NODATA === 'nodata');
  const r = L?.stats(S, '2026-10-01', '2026-10-31');
  ok('y cuenta igual que la app: 1 regla rota cruzando el mes, 1 sin dato', r?.reglasRotas === 1 && r?.sinDato === 1);
}
});

seccion('== 20. Horarios: editar, ordenar el día y "ahora" ==', async () => {
{
  const { p, c } = await abrirEn(HOY_FIJO, estado());          // miércoles 12:00
  await ir(p, 'mas');
  const editar = async (hid, campos) => {
    await p.locator(`[data-act="editH"][data-h="${hid}"]`).click();
    for (const [sel, v] of Object.entries(campos)) await p.fill(sel, v);
    await p.locator('[data-x="o"]').click(); await p.waitForTimeout(150);
  };
  await editar('hB', { '#en': 'Meditar caminando', '#eh': '07:15', '#ef': '08:00' });
  await editar('hA', { '#eh': '11:30', '#ef': '12:30' });
  const hs = await p.evaluate(() => window.__prime.S.habits.map(h => [h.name, h.hora, h.hasta].join('|')));
  ok('guarda nombre y horario: ' + hs.join(' / '), hs.includes('Meditar caminando|07:15|08:00') && hs.includes('Leer|11:30|12:30'));
  ok('Más muestra el horario', (await p.locator('#app').innerText()).includes('07:15–08:00'));
  await ir(p, 'hoy');
  const nombres = await p.locator('.hab .nm').allInnerTexts();
  ok('Hoy ordena por horario: ' + nombres.join(' → '), nombres[0] === 'Meditar caminando' && nombres[1] === 'Leer');
  ok('marca el bloque de ahora (12:00 cae en 11:30–12:30)', (await p.locator('.hab.ahora').count()) === 1 && /Ahora[\s\S]*Leer/.test(await p.locator('.hab').nth(1).innerText()));
  await ir(p, 'mas');
  await p.locator('[data-act="editH"][data-h="hA"]').click();
  await p.fill('#eh', ''); await p.fill('#ef', '09:00');
  await p.locator('[data-x="o"]').click(); await p.waitForTimeout(150);
  ok('no acepta un "hasta" sin "desde"', (await p.evaluate(() => window.__prime.S.habits[0].hora)) === '11:30'
    && (await p.evaluate(() => document.body.innerText.includes('Poné primero la hora de inicio'))));
  await p.fill('#eh', '10:00'); await p.fill('#ef', '10:00');
  await p.locator('#ef').press('Enter'); await p.waitForTimeout(150);
  ok('no acepta un fin igual al inicio (y Enter guarda)', (await p.evaluate(() => window.__prime.S.habits[0].hasta)) === '12:30'
    && (await p.evaluate(() => document.body.innerText.includes('El fin tiene que ser distinto del inicio'))));
  ok('un bloque con fin igual al inicio dura 15 minutos, no el día entero',
    await p.evaluate(() => { const P = window.__prime, h = { hora: '10:00', hasta: '10:00' }; return P.esAhora(h, 600) && !P.esAhora(h, 18 * 60); }));
  await c.close();
}
});

seccion('== 21. Feriados ==', async () => {
{
  // Martes 13/10, último cierre el viernes 9: el lunes 12 fue feriado.
  const { p, c } = await abrirEn('2026-10-13', estado({ lastClosed: '2026-10-09' }));
  const r = await p.evaluate(() => { const P = window.__prime; return [P.getMark('2026-10-12', 'hA'), P.getMark('2026-10-11', 'hA')]; });
  ok('el feriado del lunes 12/10 se cierra en azul, como el finde (obtuvo ' + r + ')', r[0] === 'blue' && r[1] === 'blue');
  await c.close();
}
{
  // El mismo lunes 12/10, abierto ese día, con el viernes en amarillo (el finde se cierra en azul al abrir)
  const { p, c } = await abrirEn('2026-10-12', estado({ lastClosed: '2026-10-09', marks: { '2026-10-09': { hA: 'yellow' } } }));
  const cab = await p.locator('.libre-l').first().innerText();
  ok('el feriado se anuncia como día libre: ' + JSON.stringify(cab), /^Es feriado: lo que no marques no descuenta/.test(cab));
  ok('y no hay aviso de riesgo', await p.locator('.hab .warn').count() === 0);
  await p.locator('[data-act="feriado"]').click(); await p.waitForTimeout(150);
  ok('"Hoy trabajo" lo vuelve día hábil, y vuelve el aviso',
    await p.locator('.hab .warn').count() === 1 && await p.evaluate(() => !window.__prime.esLibre('2026-10-12')));
  await c.close();
}
{
  // Un miércoles común que el usuario declara feriado
  const { p, c } = await abrirEn(HOY_FIJO, estado());
  await p.locator('[data-act="feriado"]').click(); await p.waitForTimeout(150);
  ok('"hoy es feriado" lo toma como día libre', await p.evaluate(() => window.__prime.esLibre('2026-10-14'))
    && (await p.locator('.libre-l').first().innerText()).startsWith('Es feriado'));
  await c.close();
}
});

seccion('== 22. Lo de anoche se confirma a la mañana ==', async () => {
{
  // Miércoles 14/10: el martes se marcó Meditar y quedaron sin marcar Leer (23:30) y Magnesio (22:30).
  const st = estado({ lastClosed: '2026-10-12', marks: { '2026-10-13': { hB: 'green' } }, habits: [
    { id: 'hA', name: 'Leer', order: 0, hora: '23:30' }, { id: 'hB', name: 'Meditar', order: 1, hora: '07:15' },
    { id: 'hC', name: 'Magnesio', order: 2, hora: '22:30' }] });
  const { p, c } = await abrirEn(HOY_FIJO, st);
  ok('avisa que ayer quedaron 2 sin marcar', /^Ayer quedaron 2 hábitos sin marcar\.\s*Completar$/.test((await p.locator('.pend').innerText()).trim()));
  await p.locator('.pend [data-act="dia"]').click(); await p.waitForTimeout(150);
  ok('"Completar" lleva a ese día', /Martes 13 de octubre\s*Mirando otro día/.test(await p.locator('.cielo h1').innerText()) && await p.locator('.pend').count() === 0);
  await p.locator('.dot[data-h="hC"]').click(); await p.waitForTimeout(100);
  await p.locator('.hab .cuerpo[data-h="hA"]').click(); await p.locator('.opt').nth(1).click(); await p.waitForTimeout(150);
  const r = await p.evaluate(() => { const P = window.__prime;
    return [P.getMark('2026-10-13', 'hC'), P.getMark('2026-10-13', 'hA'), P.originOf(P.S, '2026-10-13', 'hC')]; });
  ok('se marca ahí, como marca tuya (' + r + ')', r.join() === 'green,yellow,manual');
  await p.locator('[data-act="dia"][data-d="2026-10-14"]').click(); await p.waitForTimeout(100);
  ok('y de vuelta en hoy el aviso ya no está', /Miércoles 14/.test(await p.locator('.cielo h1').innerText()) && await p.locator('.pend').count() === 0);
  await c.close();
}
{
  // Martes 13/10 después del lunes feriado: el viernes quedó 4 días atrás, ya no se pregunta.
  const { p, c } = await abrirEn('2026-10-13', estado({ lastClosed: '2026-10-08' }));
  ok('después de un finde largo no pregunta por el viernes', await p.locator('.pend').count() === 0);
  await c.close();
}
});

seccion('== 23. Recordatorios en el calendario (.ics) ==', async () => {
{
  const st = estado({ habits: [
    { id: 'h1', name: 'Levantarme 07:00', order: 0, hora: '07:00' },
    { id: 'h2', name: 'Tomar creatina', order: 1, hora: '07:00' },
    { id: 'h3', name: 'Inglés', order: 2, hora: '21:30', hasta: '22:00' },
    { id: 'h4', name: 'Leer en la cama', order: 3, hora: '23:30', hasta: '23:45' },
    { id: 'h5', name: 'Elegir bien con el azúcar', order: 4 }] });
  const { p, c } = await abrirEn(HOY_FIJO, st);
  await ir(p, 'mas');
  const apk = p.locator('#bajarApk');
  ok('en la web, Más ofrece bajar la app de Android', await apk.count() === 1
    && await apk.getAttribute('href') === 'https://github.com/sotogaston/mi-prime/releases/download/android/mi-prime.apk');
  ok('en la web no aparece la tarjeta de avisos del celular', await p.locator('#avisosEstado').count() === 0);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-act="ics"]').click()]);
  const ics = await readFile(await dl.path(), 'utf8');
  const plano = ics.replace(/\r\n /g, '');                   // deshace el plegado de líneas
  ok('se descarga mi-prime-recordatorios.ics', dl.suggestedFilename() === 'mi-prime-recordatorios.ics');
  ok('un evento por horario: 3 (07:00 junta dos hábitos)', (ics.match(/BEGIN:VEVENT/g) || []).length === 3);
  ok('07:00 agrupa levantarse y creatina', plano.includes('SUMMARY:Levantarme 07:00 · Tomar creatina'));
  ok('de lunes a viernes', (ics.match(/RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR/g) || []).length === 3);
  ok('arranca el miércoles 14/10, con zona horaria explícita', /DTSTART;TZID=[^:]+:20261014T070000/.test(plano));
  ok('saltea los feriados (9/11 y 23/11)', /EXDATE;TZID=[^:]+:[^\r]*20261109T213000/.test(plano) && plano.includes('20261123T213000'));
  ok('avisa al empezar cada evento', (ics.match(/TRIGGER:PT0S/g) || []).length === 3);
  ok('líneas de 75 octetos como máximo y fin de línea CRLF',
    ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(ics));
  ok('el hábito sin horario no genera aviso', !plano.includes('azúcar'));
  ok('explica cómo importarlo', (await p.locator('.sheet').innerText()).includes('Google Calendar'));
  await c.close();
  const L = cargarLogica(estado());
  const cruza = L.generarICS([{ id: 'x', name: 'Tarde', hora: '23:30', hasta: '00:15' }], HOY_FIJO, 'u', [], new Date(), 'America/Argentina/Buenos_Aires');
  ok('un bloque que cruza la medianoche termina al día siguiente', cruza.includes(':20261015T001500') && cruza.includes('TZOFFSETTO:-0300'));
}
});

seccion('== 24. La app abierta de un día para el otro ==', async () => {
{
  // Se marca a la noche, el teléfono se bloquea y la app se retoma a la mañana sin recargar.
  const st = estado({ lastClosed: '2026-10-13', habits: [{ id: 'hA', name: 'Leer', order: 0, hora: '23:30' }] });
  const { p, c } = await abrirEn(HOY_FIJO, st);
  await c.clock.setFixedTime(new Date('2026-10-15T07:10:00'));      // jueves a la mañana
  await Promise.all([p.waitForEvent('load'), p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))]);
  await p.waitForTimeout(250);
  const cab = (await p.locator('.cielo h1').innerText()).split('\n')[0];
  ok('al volver a la app con otra fecha, se recarga en el día nuevo: ' + JSON.stringify(cab), /Jueves 15/.test(cab));
  ok('y pregunta por lo que quedó sin marcar ayer', /Ayer quedó 1 hábito sin marcar/.test(await p.locator('.pend').innerText()));
  await c.close();
}
});

seccion('== 25. Plan de avisos de la app de Android ==', async () => {
{
  const S = estado({ habits: [
    { id: 'h1', name: 'Levantarme 07:00', order: 0, hora: '07:00' },
    { id: 'h2', name: 'Tomar creatina', order: 1, hora: '07:00' },
    { id: 'h3', name: 'Inglés', order: 2, hora: '21:30', hasta: '22:00' },
    { id: 'h4', name: 'Dormir 7 hs', order: 3 }] });
  const L = cargarLogica(S);
  const fecha = a => L.iso(a.at), dia = a => a.at.getDay();
  // Viernes 6/11 a las 06:00: el lunes 9/11 es feriado
  const plan = L.planAvisos(S.habits, new Date(2026, 10, 6, 6, 0), 14, new Set());
  ok('solo días hábiles: ni sábados ni domingos', plan.length > 0 && plan.every(a => dia(a) >= 1 && dia(a) <= 5));
  ok('saltea los feriados (9/11 y 23/11 no avisan)', !plan.some(a => ['2026-11-09', '2026-11-23'].includes(fecha(a))));
  ok('los hábitos a la misma hora van en un solo aviso', plan.filter(a => fecha(a) === '2026-11-06' && a.at.getHours() === 7)
    .map(a => a.title).join() === 'Levantarme 07:00 · Tomar creatina');
  ok('el hábito sin horario no avisa', !plan.some(a => a.title.includes('Dormir')));
  ok('ids únicos y de 32 bits', new Set(plan.map(a => a.id)).size === plan.length && plan.every(a => Number.isInteger(a.id) && a.id < 2 ** 31));
  ok('el texto dice el horario y qué hacer', plan.find(a => a.title === 'Inglés').body === '21:30–22:00 · Tocá para marcarlo');
  // Hoy a las 08:00, con la creatina ya marcada: no avisa lo pasado ni lo hecho
  const hoy = L.planAvisos(S.habits, new Date(2026, 9, 14, 8, 0), 1, new Set(['h3']));
  ok('de hoy no avisa lo que ya pasó ni lo que ya marcaste', hoy.length === 0);
  const hoy2 = L.planAvisos(S.habits, new Date(2026, 9, 14, 6, 0), 1, new Set(['h2']));
  ok('si en un horario queda algo sin marcar, avisa solo eso', hoy2.find(a => a.at.getHours() === 7)?.title === 'Levantarme 07:00');
}
});

seccion('== 26. App de Android: avisos y respaldo ==', async () => {
{
  // Capacitor simulado: registra cada llamada a los plugins nativos
  const capacitorFalso = () => {
    window.__llamadas = []; window.__pendientes = [];
    window.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'android',
      nativePromise: async (plugin, metodo, op = {}) => {
        window.__llamadas.push({ plugin, metodo, op: JSON.parse(JSON.stringify(op)) });
        if (metodo === 'checkPermissions') return { display: 'granted' };
        if (metodo === 'getPending') return { notifications: window.__pendientes.map(id => ({ id })) };
        if (metodo === 'cancel') { window.__pendientes = []; return {}; }
        if (metodo === 'schedule') { window.__pendientes.push(...op.notifications.map(n => n.id)); return { notifications: op.notifications.map(n => ({ id: n.id })) }; }
        if (metodo === 'writeFile') return { uri: 'file:///data/cache/' + op.path };
        return {};
      }
    };
  };
  const st = estado({ lastClosed: '2026-10-12', habits: [
    { id: 'h1', name: 'Levantarme 07:00', order: 0, hora: '07:00' },
    { id: 'h2', name: 'Meditar caminando', order: 1, hora: '07:15', hasta: '08:00' },
    { id: 'h3', name: 'Magnesio', order: 2, hora: '22:30' },
    { id: 'h4', name: 'Leer', order: 3, hora: '23:30' }] });
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c.clock.setFixedTime(new Date('2026-10-13T07:05:00'));          // martes 07:05
  await c.addInitScript(s => localStorage.setItem('miPrime.v1', s), JSON.stringify(st));
  await c.addInitScript(capacitorFalso);
  const p = await c.newPage(); p.setDefaultTimeout(5000);
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto(URL); await p.waitForTimeout(1200);
  const llamadas = () => p.evaluate(() => window.__llamadas);
  const ultimaAgenda = async () => (await llamadas()).filter(l => l.metodo === 'schedule').at(-1)?.op.notifications || [];
  let ag = await ultimaAgenda();
  const ll = await llamadas();
  ok('pide permiso y crea el canal "Hábitos"', ll.some(l => l.metodo === 'checkPermissions') && ll.some(l => l.metodo === 'createChannel' && l.op.id === 'habitos' && l.op.importance === 4));
  ok(`programa 14 días hábiles × 4 horarios, menos el de las 07:00 de hoy que ya pasó: 39 (obtuvo ${ag.length})`, ag.length === 39);
  const primero = ag.slice().sort((a, b) => a.schedule.at.localeCompare(b.schedule.at))[0];
  ok('el primero es hoy a las 07:15, en UTC exacto como lo lee Android', primero.title === 'Meditar caminando'
    && primero.schedule.at === await p.evaluate(() => new Date(2026, 9, 13, 7, 15).toISOString()) && /\.\d{3}Z$/.test(primero.schedule.at));
  ok('con alarma exacta aunque el celular esté en reposo, en el canal "Hábitos"', ag.every(n => n.schedule.allowWhileIdle && n.channelId === 'habitos'));
  // Marcar Meditar: deja de avisar hoy a las 07:15 y se reprograma todo
  await p.locator('.hab', { hasText: 'Meditar caminando' }).locator('.dot').click(); await p.waitForTimeout(1200);
  ag = await ultimaAgenda();
  ok('al marcar un hábito, hoy ya no avisa (38)', ag.length === 38 && !ag.some(n => n.id === 715));
  ok('y antes de reprogramar cancela los avisos anteriores', (await llamadas()).some(l => l.metodo === 'cancel' && l.op.notifications.length === 39));
  await p.locator('nav button[data-tab="mas"]').click(); await p.waitForTimeout(1200);
  const estadoAvisos = await p.locator('#avisosEstado').innerText();
  ok('Más muestra cuántos avisos hay y cuándo es el próximo: ' + JSON.stringify(estadoAvisos), /38 avisos programados\. El próximo: hoy a las 22:30/.test(estadoAvisos));
  ok('en la app no aparece el botón del calendario', await p.locator('[data-act="ics"]').count() === 0);
  ok('en la app no se ofrece bajar la app', await p.locator('#bajarApk').count() === 0);
  await p.locator('[data-act="probarAviso"]').click(); await p.waitForTimeout(200);
  ok('"Probar un aviso" programa uno en 5 segundos', (await llamadas()).some(l => l.metodo === 'schedule' && l.op.notifications[0].id === 999999));
  await p.locator('[data-act="export"]').click(); await p.waitForTimeout(300);
  const ll2 = await llamadas();
  const w = ll2.find(l => l.metodo === 'writeFile'), sh = ll2.find(l => l.metodo === 'share');
  ok('exportar guarda el respaldo y abre "Compartir" (el WebView no baja archivos)',
    w?.op.path === 'mi-prime-2026-10-13.json' && JSON.parse(w.op.data).habits.length === 4 && sh?.op.files?.[0] === 'file:///data/cache/mi-prime-2026-10-13.json');
  const barra = () => llamadas().then(l => l.filter(x => x.metodo === 'setStyle').map(x => x.op.bar + ':' + x.op.style).join());
  ok('sobre el cielo de Hoy la hora y la batería van en blanco; en Más, según el tema: ' + await barra(), (await barra()) === 'StatusBar:DARK,NavigationBar:LIGHT,StatusBar:LIGHT,NavigationBar:LIGHT');
  ok('se saca el canal de vencimientos de la versión anterior', ll.some(l => l.metodo === 'deleteChannel' && l.op.id === 'finanzas') && !ll.some(l => l.metodo === 'createChannel' && l.op.id === 'finanzas'));
  ok('en la app no se registra el service worker', (await p.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length))) === 0);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
});
// Pasos de prueba: miércoles 14/10 es HOY_FIJO (el día en curso)
const PASOS = { '2026-10-05': 8000, '2026-10-06': 4000, '2026-10-07': 6500, '2026-10-08': 7000, '2026-10-09': 3000,
  '2026-10-10': 12000, '2026-10-11': 5000, '2026-10-12': 9000, '2026-10-13': 5800, '2026-10-14': 2500 };
const CAMINAR = { id: 'hP', name: 'Caminar seguido', order: 0, auto: { source: 'steps', threshold: 6000, near: 0.9 } };

seccion('== 27. Pasos: totales y promedios ==', async () => {
{
  const S = { habits: [CAMINAR], marks: {}, settings: {} };
  const L = cargarLogica(S);
  ok('la meta de pasos es 8000 si no se cambió, y la de Ajustes si se cambió', L.metaPasos(S) === 8000 && L.metaPasos({ habits: [], settings: { metaPasos: 10000 } }) === 10000);
  const plan = metaPasos => { const T = { habits: [CAMINAR], marks: {}, settings: { metaPasos }, createdAt: '2026-09-01' };
    return cargarLogica(T).planStepImport(T, { '2026-10-09': 9000, '2026-10-12': 9000, '2026-10-13': 7500 }, '2026-10-14').map(x => x.to + (x.ask ? '?' : '')).join(); };
  ok('"Caminar seguido" se marca con la misma meta: con 8000, 9.000 verde y 7.500 verde a confirmar; el 12/10 es feriado y no se mide (' + plan(8000) + ')', plan(8000) === 'green,green?');
  ok('y con 10000, 9.000 (90 %) verde a confirmar y 7.500 amarillo (' + plan(10000) + ')', plan(10000) === 'green?,yellow');
  const reg = L.pasosDeRegistros([
    { startDate: new Date(2026, 9, 12, 9).toISOString(), value: 3000, sourceBundleId: 'com.sec.android.app.shealth' },
    { startDate: new Date(2026, 9, 12, 23, 30).toISOString(), value: 1000, sourceBundleId: 'com.sec.android.app.shealth' },
    { startDate: new Date(2026, 9, 13, 0, 10).toISOString(), value: 500, sourceBundleId: 'com.sec.android.app.shealth' },
    { startDate: new Date(2026, 9, 12, 9).toISOString(), value: 2900, sourceBundleId: 'com.google.android.apps.fitness' },
    { startDate: 'basura', value: 10 }, { startDate: new Date(2026, 9, 12).toISOString(), value: 'x' }]);
  ok('plan B: suma registros por día local, de una sola app (la de más pasos), sin contar dos veces',
    JSON.stringify(reg.porDia) === '{"2026-10-12":4000,"2026-10-13":500}' && reg.app === 'com.sec.android.app.shealth' && reg.apps.length === 2);
  ok('Health Connect guarda los días válidos y descarta basura', L.mezclarPasos(S, { '2026-10-12': 7000.4, '2026-10-13': 3000, x: 5, '2026-10-14': -1 }, 'hc') === 2
    && S.pasos['2026-10-12'] === 7000 && !('x' in S.pasos) && !('2026-10-14' in S.pasos));
  L.mezclarPasos(S, { '2026-10-12': 6900 }, 'hc');
  ok('Health Connect manda: si recalculó un día, lo pisa', S.pasos['2026-10-12'] === 6900);
  L.mezclarPasos(S, { '2026-10-12': 100, '2026-10-11': 8000 }, 'csv');
  ok('el CSV de Samsung solo completa o sube, nunca baja', S.pasos['2026-10-12'] === 6900 && S.pasos['2026-10-11'] === 8000);
  const r = (v, d) => JSON.stringify(L.rangoPasos(v, d));
  ok('la semana va de lunes a domingo, aunque cruce el mes', r('semana', '2026-10-14') === '{"desde":"2026-10-12","hasta":"2026-10-18"}'
    && r('semana', '2026-10-01') === '{"desde":"2026-09-28","hasta":"2026-10-04"}' && r('semana', '2026-10-18') === '{"desde":"2026-10-12","hasta":"2026-10-18"}');
  ok('mes y año completos', r('mes', '2026-02-10') === '{"desde":"2026-02-01","hasta":"2026-02-28"}' && r('anio', '2026-10-14') === '{"desde":"2026-01-01","hasta":"2026-12-31"}');
  ok('avanzar un mes desde el 31 cae en el mes siguiente', L.moverPasos('mes', '2026-01-31', 1) === '2026-02-01' && L.moverPasos('semana', '2026-10-14', -1) === '2026-10-07');
  const sem = L.resumenPasos(PASOS, '2026-10-12', '2026-10-18', 6000, '2026-10-14');
  ok(`semana: total con hoy (17.300), promedio sin hoy que sigue sumando (7.400) → ${sem.total} / ${sem.promedio}`,
    sem.total === 17300 && sem.promedio === 7400 && sem.diasPromedio === 2 && sem.dias === 3);
  ok('semana: 1 de 3 días con meta, mejor el lunes 12', sem.conMeta === 1 && sem.mejor.fecha === '2026-10-12' && sem.mejor.pasos === 9000);
  ok('los días que no llegaron no tienen dato', sem.serie.length === 7 && sem.serie.slice(3).every(x => x.pasos === null));
  const mes = L.resumenPasos(PASOS, '2026-10-01', '2026-10-31', 6000, '2026-10-14');
  ok(`octubre: 62.800 pasos, 6.700 por día, 5 de 10 días con meta → ${mes.total} / ${mes.promedio} / ${mes.conMeta}`, mes.total === 62800 && mes.promedio === 6700 && mes.conMeta === 5);
  const solo = L.resumenPasos({ '2026-10-14': 2500 }, '2026-10-12', '2026-10-18', 6000, '2026-10-14');
  ok('si hoy es el único día con dato, el promedio es hoy', solo.promedio === 2500);
  ok('un día sin registro no cuenta como 0 en el promedio', L.resumenPasos({ '2026-10-12': 8000 }, '2026-10-12', '2026-10-13', 6000, '2026-10-14').promedio === 8000);
  const libre = L.esLibre;
  const semL = L.resumenPasos(PASOS, '2026-10-05', '2026-10-11', 6000, '2026-10-14', libre);
  ok(`la meta solo cuenta de lunes a viernes: semana del 5, 3 de 5 hábiles (el sábado de 12.000 no suma) → ${semL.conMeta}/${semL.habiles}`,
    semL.conMeta === 3 && semL.habiles === 5 && semL.total === 45500 && semL.serie[5].libre && !semL.serie[0].libre);
  ok('un feriado tampoco tiene meta (lunes 12/10)', L.resumenPasos(PASOS, '2026-10-12', '2026-10-12', 6000, '2026-10-14', libre).habiles === 0);
  {
    const T = { habits: [{ ...CAMINAR, goal: { unidad: 'min', piso: 6, meta: 10, sube: 5, tope: 45, desde: '2026-09-01' } }],
      marks: { '2026-10-07': { hP: 'yellow' }, '2026-10-08': { hP: 'yellow' } }, autoClosed: { '2026-10-07': ['hP'] },
      settings: { metaPasos: 8000 }, createdAt: '2026-09-01',
      pasos: { '2026-08-20': 9000, '2026-10-06': 9000, '2026-10-07': 8500, '2026-10-08': 9000, '2026-10-09': 7999,
               '2026-10-10': 12000, '2026-10-12': 9000, '2026-10-14': 8100, '2026-10-15': 9000 } };
    const M = cargarLogica(T);
    const marcados = M.marcarPorPasos(T, '2026-10-14');
    ok('llegar a 8.000 en día hábil marca "Caminar seguido" en verde solo: ' + marcados.join(), marcados.join() === '2026-10-06,2026-10-07,2026-10-14');
    ok('como marca de la app (si la tocás, pasa a ser tuya)', M.originOf(T, '2026-10-06', 'hP') === 'auto' && M.getMark('2026-10-07', 'hP') === 'green');
    ok('no toca lo que marcaste vos, ni el finde, ni el feriado, ni 7.999, ni el futuro, ni antes de empezar',
      T.marks['2026-10-08'].hP === 'yellow' && !T.marks['2026-10-10'] && !T.marks['2026-10-12'] && !T.marks['2026-10-09']
      && !T.marks['2026-10-15'] && !T.marks['2026-08-20']);
    ok('marcar dos veces no cambia nada', M.marcarPorPasos(T, '2026-10-14').length === 0);
    for (let i = 1; i <= 30; i++) (T.marks[M.iso(new Date(2026, 8, i))] ||= {}).hP = 'green';
    M.evaluarProgresion(T, '2026-10-14');
    ok('la meta en minutos del hábito de pasos ya no sube ni baja (se mide en pasos)', T.habits[0].goal.meta === 10);
  }
  const anio = L.resumenAnual(PASOS, 2026, 6000, '2026-10-14');
  ok('año: un resumen por mes, octubre con su promedio y los demás vacíos', anio.length === 12 && anio[9].promedio === 6700 && anio[8].dias === 0);
}
});

seccion('== 28. Pasos en la web ==', async () => {
{
  const st = { ...estado({ habits: [CAMINAR, { id: 'hA', name: 'Leer', order: 1 }] }), pasos: PASOS };
  st.settings.metaPasos = 6000;
  const { p, c, errs } = await abrirEn(HOY_FIJO, st);
  const fila = p.locator('.hab', { hasText: 'Caminar seguido' });
  ok('en Hoy, "Caminar seguido" muestra los pasos de hoy contra la meta: ' + await fila.locator('.nm small').first().innerText(),
    (await fila.locator('.nm small').first().innerText()).includes('2.500 de 6.000 pasos') && await fila.locator('.dot[data-goal]').count() === 0);
  await ir(p, 'pasos');
  const hero = async () => (await p.locator('.hero').first().innerText()).split('\n')[0];
  const stats = async () => (await p.locator('.stats .stat b').allInnerTexts()).join(' | ');
  ok('arranca en la semana actual: ' + await p.locator('.mnav b').innerText(), (await p.locator('.mnav b').innerText()) === '12 al 18 de octubre');
  ok('total de la semana 17.300: ' + await hero(), await hero() === '17.300');
  ok('promedio 7.400; días hábiles con meta 0/2 (el lunes 12 es feriado); mejor 9.000: ' + await stats(), await stats() === '7.400 | 0/2 | 9.000');
  ok('no deja ir al futuro', await p.locator('[data-act="pmover"][data-n="1"]').isDisabled());
  ok('7 barras para tocar, la línea de meta en 6K', await p.locator('rect[data-act="pbar"]').count() === 7 && (await p.locator('svg', { has: p.locator('rect[data-act="pbar"]') }).innerHTML()).includes('Meta 6K'));
  await p.locator('rect[data-act="pbar"][data-i="0"]').click();
  ok('tocar una barra muestra el día: ' + await p.locator('#pdet').innerText(), (await p.locator('#pdet').innerText()) === 'Lun 12 oct: 9.000 pasos · día libre');
  ok('los días libres van en azul, sin meta (el feriado 12)', (await p.locator('svg path[fill="var(--free)"]').count()) === 1);
  await p.locator('[data-act="pmover"][data-n="-1"]').click(); await p.waitForTimeout(100);
  ok('la semana anterior: 45.500 y 6.500 por día', (await p.locator('.mnav b').innerText()) === '5 al 11 de octubre' && await hero() === '45.500' && (await stats()).startsWith('6.500'));
  await p.locator('[data-act="pvista"][data-v="mes"]').click(); await p.waitForTimeout(100);
  ok('mes: octubre, 62.800 pasos, 6.700 por día, 3/7 hábiles con meta (sin finde ni feriado), mejor 12.000: ' + await stats(), (await p.locator('.mnav b').innerText()) === 'Octubre 2026'
    && await hero() === '62.800' && await stats() === '6.700 | 3/7 | 12.000' && await p.locator('rect[data-act="pbar"]').count() === 31
    && await p.locator('svg path[fill="var(--free)"]').count() === 3);
  await p.locator('summary').click();
  ok('"Ver los números" lista los 10 días con pasos', await p.locator('details tr').count() === 11);
  await p.locator('[data-act="pvista"][data-v="anio"]').click(); await p.waitForTimeout(100);
  ok('año: 12 barras (promedio de cada mes) y el total', (await p.locator('.mnav b').innerText()) === '2026' && await p.locator('rect[data-act="pbar"]').count() === 12 && await hero() === '62.800');
  await p.locator('rect[data-act="pbar"][data-i="9"]').click();
  ok('tocar octubre: ' + await p.locator('#pdet').innerText(), (await p.locator('#pdet').innerText()) === 'Octubre: 6.700 pasos por día · 62.800 en total');
  await p.locator('[data-act="pvista"][data-v="dia"]').click(); await p.waitForTimeout(100);
  ok('al cambiar de vista sigue en la fecha que venías mirando (mié 7)', (await p.locator('.mnav b').innerText()) === 'Mié 7 oct');
  ok('día cumplido: 6.500 pasos, 108 % (no se corta en 100)', await hero() === '6.500' && (await p.locator('.hero').innerText()).includes('108 % de la meta'));
  ok('vs. los 7 días anteriores (solo 2 con dato, promedio 6.000): ' + await stats(), await stats() === '6.000 | 6.000 | +500');
  await p.locator('[data-act="pmover"][data-n="1"]').click(); await p.locator('[data-act="pmover"][data-n="1"]').click(); await p.locator('[data-act="pmover"][data-n="1"]').click();
  ok('un sábado es día libre: sin meta ni barra de avance', (await p.locator('.mnav b').innerText()) === 'Sáb 10 oct'
    && (await p.locator('.hero').innerText()).includes('día libre, sin meta') && await p.locator('.meter').count() === 0
    && (await stats()).startsWith('Libre'));
  for (let i = 0; i < 4; i++) await p.locator('[data-act="pmover"][data-n="1"]').click();
  ok('día: hoy, 2.500 pasos, 42 % de la meta', (await p.locator('.mnav b').innerText()) === 'Hoy' && (await p.locator('.hero').innerText()).includes('42 % de la meta'));
  ok('día: meta, promedio de los 7 días anteriores y diferencia: ' + await stats(), await stats() === '6.000 | 6.900 | −4.400');
  ok('día: la semana de ese día con hoy resaltado', await p.locator('svg path[opacity]').count() === 2);
  ok('en la web ofrece importar el CSV', await p.locator('[data-act="importPasos"]').count() === 1 && await p.locator('[data-act="hcConectar"]').count() === 0);
  await p.locator('[data-act="pmeta"]').click(); await p.waitForTimeout(100);
  await p.locator('#metaPasos').fill('500'); await p.locator('.sheet [data-x="o"]').click();
  ok('la meta no acepta menos de 1.000', (await p.evaluate(() => window.__prime.S.settings.metaPasos)) === 6000 && await p.locator('#metaPasos').count() === 1);
  await p.locator('#metaPasos').fill('8000'); await p.locator('#metaPasos').press('Enter'); await p.waitForTimeout(150);
  ok('cambiar la meta a 8.000 mueve la línea y los días con meta', (await p.evaluate(() => window.__prime.S.settings.metaPasos)) === 8000
    && (await p.locator('svg', { has: p.locator('rect[data-act="pbar"]') }).innerHTML()).includes('Meta 8K') && /Meta de todos los días: 8\.000 pasos/.test(await p.locator('#view').innerText())
    && (await stats()).startsWith('8.000'));
  await p.evaluate(() => { window.__prime.S.settings.metaPasos = 6000; window.__prime.save(); window.__prime.render(); });
  ok('avisa que hay 6 días hábiles de "Caminar seguido" para revisar (sin finde ni feriado)', /6 días/.test(await p.locator('.alert.good').innerText()));
  await p.locator('[data-act="pmarcar"]').click(); await p.waitForTimeout(150);
  ok('"Revisar" abre la misma hoja que el import', (await p.locator('.sheet h3').innerText()) === 'Importar pasos' && await p.locator('.sheet input[type=checkbox]').count() === 6);
  await p.locator('.sheet [data-x="c"]').click();
  // CSV de Samsung Health: suma días y nunca baja uno que ya estaba
  const csv = ['com.samsung.shealth.step_daily_trend,6313002,1', 'update_time,source_pkg_name,count,distance,day_time,',
    '2026-10-04 23:00:00.000,com.sec.android.app.shealth,7777,5000,2026-10-04 00:00:00.000,',
    '2026-10-12 23:00:00.000,com.sec.android.app.shealth,100,80,2026-10-12 00:00:00.000,'].join('\n');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.locator('[data-act="importPasos"]').click()]);
  await fc.setFiles({ name: 'com.samsung.shealth.step_daily_trend.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForTimeout(300);
  const pasos = await p.evaluate(() => window.__prime.S.pasos);
  ok('el CSV suma el 04/10 (7.777) y no baja el 12/10', pasos['2026-10-04'] === 7777 && pasos['2026-10-12'] === 9000);
  ok('avisa cuántos días cargó', /1 día de pasos cargado/.test(await p.locator('body').innerText()));
  await p.waitForTimeout(1400);
  ok('y después propone marcar "Caminar seguido"', (await p.locator('.sheet h3').innerText().catch(() => '')) === 'Importar pasos');
  const resp = await p.evaluate(() => {
    const P = window.__prime, base = JSON.parse(JSON.stringify(P.S)), r = [];
    for (const pasos of [{ '2026-10-12': 9000 }, { '2026-10-12': -5 }, { '2026-10-12': 1.5 }, { hoy: 3 }])
      try { P.prepararRespaldo(JSON.stringify({ ...base, pasos })); r.push('ok'); } catch (e) { r.push('no'); }
    return r.join();
  });
  ok('el respaldo trae los pasos y rechaza pasos rotos (' + resp + ')', resp === 'ok,no,no,no');
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
});

seccion('== 29. App de Android: pasos desde Health Connect ==', async () => {
{
  // Health Connect simulado: disponible, con permiso o no, y los pasos por día como los devuelve capacitor-health
  const capacitorPasos = cfg => {
    window.__llamadas = []; window.__hc = cfg;
    window.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'android',
      nativePromise: async (plugin, metodo, op = {}) => {
        window.__llamadas.push({ plugin, metodo, op: JSON.parse(JSON.stringify(op)) });
        const hc = window.__hc;
        if (plugin !== 'HealthPlugin') return metodo === 'checkPermissions' ? { display: 'granted' } : metodo === 'getPending' ? { notifications: [] } : {};
        if (metodo === 'isHealthAvailable') return { available: hc.disponible };
        if (metodo === 'checkHealthPermissions') return { permissions: { READ_STEPS: hc.permiso } };
        if (metodo === 'requestHealthPermissions') { hc.permiso = hc.otorga; return { permissions: { READ_STEPS: hc.permiso } }; }
        if (metodo === 'queryAggregated') {
          if (hc.limite && op.startDate < hc.limite) throw new Error('Requested time range is outside the history window');
          return { aggregatedData: hc.datos };
        }
        if (metodo === 'queryRecords') return { records: hc.registros || [] };
        return {};
      }
    };
  };
  const abrirApp = async (cfg, ajustes = {}) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await c.clock.setFixedTime(new Date('2026-10-14T09:00:00'));
    const st = estado({ habits: [CAMINAR] }); Object.assign(st.settings, { metaPasos: 6000 }, ajustes);
    await c.addInitScript(s => localStorage.setItem('miPrime.v1', s), JSON.stringify(st));
    await c.addInitScript(capacitorPasos, cfg);
    const p = await c.newPage(); p.setDefaultTimeout(5000);
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(URL); await p.waitForTimeout(400);
    return { c, p, errs, llamadas: () => p.evaluate(() => window.__llamadas.filter(l => l.plugin === 'HealthPlugin')) };
  };
  const datos = [
    { startDate: '2026-10-11T00:00', endDate: '2026-10-12T00:00', value: null },
    { startDate: '2026-10-12T00:00', endDate: '2026-10-13T00:00', value: 9000 },
    { startDate: '2026-10-13T00:00', endDate: '2026-10-14T00:00', value: 5800 },
    { startDate: '2026-10-14T00:00', endDate: '2026-10-14T09:00', value: 2500 }];
  let { c, p, errs, llamadas } = await abrirApp({ disponible: true, permiso: false, otorga: true, datos });
  ok('al abrir mira Health Connect pero no pide permiso de sorpresa',
    (await llamadas()).some(l => l.metodo === 'checkHealthPermissions') && !(await llamadas()).some(l => l.metodo === 'requestHealthPermissions'));
  await ir(p, 'pasos');
  ok('sin permiso, Pasos ofrece conectar', await p.locator('[data-act="hcConectar"]').count() === 1 && await p.locator('[data-act="importPasos"]').count() === 0);
  await p.locator('[data-act="hcConectar"]').click(); await p.waitForTimeout(300);
  const pedido = (await llamadas()).find(l => l.metodo === 'requestHealthPermissions');
  const q1 = (await llamadas()).filter(l => l.metodo === 'queryAggregated').at(-1);
  ok('el botón pide leer pasos y calorías de actividad, nada más', JSON.stringify(pedido?.op) === '{"permissions":["READ_STEPS","READ_ACTIVE_CALORIES"]}');
  const diasAtras = (new Date('2026-10-14T09:00:00') - new Date(q1?.op.startDate)) / 864e5;
  ok(`la primera vez lee desde la medianoche de hace 29 días, dentro de los 30 que deja Health Connect sin permiso de historial (${diasAtras})`,
    q1?.op.dataType === 'steps' && q1.op.bucket === 'day' && q1.op.startDate === await p.evaluate(() => new Date(2026, 8, 15).toISOString()) && diasAtras < 30);
  const S1 = await p.evaluate(() => window.__prime.S);
  ok('guarda los pasos por día y saltea los días sin dato', JSON.stringify(S1.pasos) === '{"2026-10-12":9000,"2026-10-13":5800,"2026-10-14":2500}'
    && S1.settings.pasosHasta === '2026-10-14');
  ok('Pasos ya muestra la semana: 17.300', (await p.locator('.hero').first().innerText()).startsWith('17.300') && await p.locator('[data-act="hcConectar"]').count() === 0);
  ok('dice cuándo se actualizó', /Health Connect · actualizado a las 09:00/.test(await p.locator('#view').innerText()));
  await p.evaluate(() => { window.__hc.datos = [{ startDate: '2026-10-13T00:00', endDate: '2026-10-14T00:00', value: 6100 }]; });
  await p.locator('[data-act="hcActualizar"]').click(); await p.waitForTimeout(300);
  const q2 = (await llamadas()).filter(l => l.metodo === 'queryAggregated').at(-1);
  ok('después lee desde 3 días antes del último leído', q2.op.startDate === await p.evaluate(() => new Date(2026, 9, 11).toISOString()));
  ok('y si Samsung Health recalculó un día, se corrige', (await p.evaluate(() => window.__prime.S.pasos['2026-10-13'])) === 6100);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();

  // Si la última lectura quedó muy atrás y Health Connect corta, se vuelve a los últimos 29 días
  ({ c, p, errs, llamadas } = await abrirApp({ disponible: true, permiso: true, datos, limite: new Date(2026, 8, 14).toISOString() }, { pasosHasta: '2026-08-01' }));
  await ir(p, 'pasos'); await p.waitForTimeout(300);
  const qs = (await llamadas()).filter(l => l.metodo === 'queryAggregated');
  ok('si Health Connect corta por el historial, reintenta con los últimos 29 días y lee igual',
    qs.length >= 2 && qs[0].op.startDate === await p.evaluate(() => new Date(2026, 6, 29).toISOString())
    && (await p.evaluate(() => window.__prime.S.pasos['2026-10-12'])) === 9000 && await p.locator('[data-act="hcConectar"]').count() === 0);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();

  // Plan B: sin suma por día, pero con registros sueltos de dos apps
  const registros = [
    { startDate: '2026-10-13T12:00:00.000Z', endDate: '2026-10-13T12:30:00.000Z', value: 4000, sourceBundleId: 'com.sec.android.app.shealth' },
    { startDate: '2026-10-13T20:00:00.000Z', endDate: '2026-10-13T20:30:00.000Z', value: 3500, sourceBundleId: 'com.sec.android.app.shealth' },
    { startDate: '2026-10-13T12:00:00.000Z', endDate: '2026-10-13T12:30:00.000Z', value: 3900, sourceBundleId: 'otra.app' }];
  ({ c, p, llamadas } = await abrirApp({ disponible: true, permiso: true, datos: [], registros }));
  await ir(p, 'pasos'); await p.waitForTimeout(300);
  ok('si Health Connect no suma por día, la app suma los registros de Samsung Health (7.500, sin la otra app)',
    (await p.evaluate(() => JSON.stringify(window.__prime.S.pasos))) === '{"2026-10-13":7500}');
  await c.close();

  // Health Connect sin pasos: lo dice y deja abrir Health Connect para revisar
  ({ c, p, llamadas } = await abrirApp({ disponible: true, permiso: true, datos: [], registros: [] }));
  await ir(p, 'pasos'); await p.waitForTimeout(300);
  ok('con permiso pero sin pasos en Health Connect, explica qué revisar: ' + (await p.locator('#view').innerText()).slice(0, 120).replace(/\n/g, ' '), /Health Connect no tiene pasos todavía/i.test(await p.locator('#view').innerText()));
  await p.locator('[data-act="hcAbrir"]').click(); await p.waitForTimeout(150);
  ok('y "Abrir Health Connect" lo abre', (await llamadas()).some(l => l.metodo === 'openHealthConnectSettings'));
  ok('no da por leído un día sin pasos (la próxima vez vuelve a mirar 29 días)', (await p.evaluate(() => window.__prime.S.settings.pasosHasta)) === undefined);
  await c.close();

  // Llegar a la meta en día hábil marca "Caminar seguido" solo, sin entrar a Pasos
  ({ c, p, errs } = await abrirApp({ disponible: true, permiso: true, datos: [
    { startDate: '2026-10-12T00:00', endDate: '2026-10-13T00:00', value: 9000 },
    { startDate: '2026-10-13T00:00', endDate: '2026-10-14T00:00', value: 7000 },
    { startDate: '2026-10-14T00:00', endDate: '2026-10-14T09:00', value: 6500 }] }));
  await p.waitForTimeout(300);
  const marcas = await p.evaluate(() => ({ hoy: window.__prime.getMark('2026-10-14', 'hP'), ayer: window.__prime.getMark('2026-10-13', 'hP'),
    feriado: window.__prime.getMark('2026-10-12', 'hP') }));
  ok('al abrir la app, los días hábiles que llegaron a la meta quedan en verde (hoy y ayer); el feriado no: ' + JSON.stringify(marcas),
    marcas.hoy === 'green' && marcas.ayer === 'green' && marcas.feriado === null);
  ok('Hoy ya muestra el hábito en verde y avisa', await p.locator('.hab', { hasText: 'Caminar seguido' }).locator('.dot.s-green').count() === 1
    && /en verde: llegaste a 6\.000 pasos/.test(await p.locator('body').innerText()));
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();

  ({ c, p, llamadas } = await abrirApp({ disponible: true, permiso: false, otorga: false, datos }));
  await ir(p, 'pasos');
  await p.locator('[data-act="hcConectar"]').click(); await p.waitForTimeout(300);
  ok('si no da el permiso, sigue ofreciendo conectar y no lee nada', await p.locator('[data-act="hcConectar"]').count() === 1
    && !(await llamadas()).some(l => l.metodo === 'queryAggregated'));
  await c.close();

  ({ c, p, llamadas } = await abrirApp({ disponible: false, permiso: false, otorga: false, datos }));
  await ir(p, 'pasos');
  await p.locator('[data-act="hcInstalar"]').click(); await p.waitForTimeout(200);
  ok('sin Health Connect, ofrece instalarlo', (await llamadas()).some(l => l.metodo === 'showHealthConnectInPlayStore'));
  await c.close();
}
});

seccion('== 30. Comida: metas de calorías y proteína ==', async () => {
{
  const L = cargarLogica(estado());
  const yo = { sexo: 'h', edad: 39, altura: 164, peso: 73.2, pesoMeta: 70, ritmo: 0.5, actividad: 1.55 };
  const m = L.metasNutricion(yo);
  ok(`Mifflin-St Jeor: base 1.567, gasto 2.429, −550 para 0,5 kg/semana → 1.880 kcal y 130 g, ~7 semanas: ${JSON.stringify(m)}`,
    m.tmb === 1567 && m.gasto === 2429 && m.deficit === 550 && m.kcal === 1880 && m.prot === 130 && m.semanas === 7 && m.faltan === 3.2);
  ok('con la fórmula de mujer el gasto base baja 166 kcal', L.metasNutricion({ ...yo, sexo: 'm' }).tmb === 1401);
  ok('en el peso meta no hay déficit: es mantener', L.metasNutricion({ ...yo, peso: 70 }).deficit === 0 && L.metasNutricion({ ...yo, peso: 70 }).semanas === 0);
  ok('nunca por debajo del piso de seguridad (1.500 hombre)', L.metasNutricion({ ...yo, peso: 45, altura: 150, edad: 80, actividad: 1.2, ritmo: 0.75, pesoMeta: 40 }).kcal === 1500);
  ok('perfil incompleto: no inventa una meta', L.metasNutricion({ ...yo, edad: undefined }) === null && L.metasNutricion(undefined) === null);
  ok('suma las comidas del día', JSON.stringify(L.totalComidas([{ kcal: 600, prot: 24 }, { kcal: 700, prot: 40 }])) === '{"kcal":1300,"prot":64}');
  const n = L.normalizarAnalisis({ items: [{ nombre: ' Milanesa ', porcion: '1', kcal: 450.6, proteina_g: 30 }, { nombre: '', kcal: 5 },
    { nombre: 'x', kcal: -3, proteina_g: '9' }, { nombre: 'y', kcal: 1e9, proteina_g: 1e9 }], nota: 'ok', confianza: 'rara' });
  ok('lo que dice Claude se limpia: sin nombres vacíos, sin negativos ni números absurdos',
    n.items.length === 3 && n.items[0].nombre === 'Milanesa' && n.items[0].kcal === 451 && n.items[1].kcal === 0 && n.items[1].prot === 9
    && n.items[2].kcal === 5000 && n.confianza === 'baja');
}
});

seccion('== 31. Comida en la web: perfil, a mano y foto con Claude (simulado) ==', async () => {
{
  const { p, c, errs } = await abrirEn(HOY_FIJO, estado());
  const pedidos = [];
  let respuesta = { status: 200, body: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null,
    usage: { input_tokens: 1300, output_tokens: 400 }, content: [{ type: 'text', text: JSON.stringify({ items: [
      { nombre: 'Milanesa de carne', porcion: '1 grande (180 g)', kcal: 450, proteina_g: 35 },
      { nombre: 'Puré de papas', porcion: '1 taza', kcal: 220, proteina_g: 5 }], nota: 'Sumé una cucharada de aceite.', confianza: 'media' }) }] } };
  await c.route('https://api.anthropic.com/**', async route => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    pedidos.push({ headers: route.request().headers(), body: route.request().postDataJSON(), url: route.request().url() });
    await route.fulfill({ status: respuesta.status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(respuesta.body) });
  });
  await ir(p, 'comida');
  ok('sin perfil, pide completarlo', await p.locator('[data-act="cperfil"]').count() === 1 && /Completá tu perfil/.test(await p.locator('#view').innerText()));
  await p.locator('[data-act="cperfil"]').first().click();
  for (const [id, v] of [['#pEdad', '39'], ['#pAltura', '164'], ['#pPeso', '73.2'], ['#pMeta', '70']]) await p.locator(id).fill(v);
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  const S1 = await p.evaluate(() => window.__prime.S);
  ok('el perfil calcula 1.880 kcal y 130 g por día', /^1\.880\s+kcal te quedan\s+Comiste 0 de 1\.880/.test(await p.locator('.hero').first().innerText())
    && /0 g de proteína\s+faltan 130 g/.test(await p.locator('#view').innerText()));
  ok('y guarda el perfil y el peso de hoy', S1.perfil.sexo === 'h' && S1.perfil.ritmo === 0.5 && S1.perfil.actividad === 1.55 && S1.pesos[HOY_FIJO] === 73.2);
  ok('dice cuánto falta: 3,2 kg para 70, a 0,5 kg por semana', /73,2 kg\s+faltan 3,2 para 70[\s\S]*Con tu meta bajás unos 0,5 kg por semana/.test(await p.locator('#view').innerText()));
  await p.locator('.cargar-c [data-act="cmano"]').click();
  ok('sin clave, a mano pide las calorías y avisa que con la clave las calcula Claude', (await p.locator('.sheet [data-x="o"]').innerText()) === 'Agregar'
    && /Claude las calcula/.test(await p.locator('.sheet').innerText()));
  await p.locator('#cNombre').fill('2 empanadas de carne'); await p.locator('#cKcal').fill('600'); await p.locator('#cProt').fill('24');
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  ok('agregar a mano suma al día: 600 kcal, quedan 1.280', /^1\.280\s+kcal te quedan\s+Comiste 600 de 1\.880/.test(await p.locator('.hero').first().innerText())
    && await p.locator('.comida').count() === 1);
  // Foto: sin clave, primero pide la clave
  await p.locator('[data-act="cfoto"]').click(); await p.waitForTimeout(100);
  ok('para la foto primero pide la clave de Anthropic', await p.locator('.sheet #clave').count() === 1);
  await p.locator('#clave').fill('no-es-clave'); await p.locator('.sheet [data-x="o"]').click();
  ok('rechaza algo que no es una clave', await p.locator('.sheet #clave').count() === 1 && (await p.evaluate(() => localStorage.getItem('miPrime.claveIA'))) === null);
  const CLAVE = 'sk-ant-api03-' + 'x'.repeat(40);
  await p.locator('#clave').fill(CLAVE); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  ok('la clave queda en el celular pero NO en tus datos ni en el respaldo', (await p.evaluate(() => localStorage.getItem('miPrime.claveIA'))) === CLAVE
    && !(await p.evaluate(() => JSON.stringify(window.__prime.S))).includes('sk-ant'));
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.locator('[data-act="cfoto"]').click()]);
  ok('"Sacar foto" abre la cámara (capture) y "Elegir foto" la galería', (await fc.element().getAttribute('capture')) === 'environment');
  await fc.setFiles({ name: 'plato.png', mimeType: 'image/png', buffer: PNG }); await p.waitForTimeout(300);
  await p.locator('#aclara').fill('la milanesa es de ternera');
  ok('con una foto ofrece sumar hasta 3 más', await p.locator('.sheet .fotos img').count() === 1 && /hasta 3 fotos más/.test(await p.locator('.sheet').innerText()));
  const [fcMas] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.sheet [data-x="mg"]').click()]);
  await fcMas.setFiles({ name: 'ensalada.png', mimeType: 'image/png', buffer: PNG }); await p.waitForTimeout(300);
  ok('se suma la segunda y la aclaración no se pierde', await p.locator('.sheet .fotos img').count() === 2
    && (await p.locator('#aclara').inputValue()) === 'la milanesa es de ternera' && /Analizar 2 fotos/.test(await p.locator('.sheet [data-x="o"]').innerText()));
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(1500);
  const q = pedidos.at(-1);
  ok('manda la foto a Claude Opus 5.5 con el SDK oficial, desde el celular y con tu clave', q && q.body.model === 'claude-opus-5-5' && q.headers['x-api-key'] === CLAVE
    && q.headers['anthropic-dangerous-direct-browser-access'] === 'true' && /x-stainless/i.test(Object.keys(q.headers).join(' ')));
  ok('con fallback del servidor y respuesta con JSON schema fijo', q?.body.fallbacks === 'default' && /server-side-fallback-2026-07-01/.test(q.headers['anthropic-beta'])
    && q.body.output_config?.format?.type === 'json_schema' && q.body.output_config.format.schema.required.includes('items'));
  const img = q?.body.messages[0].content.find(b => b.type === 'image'), txt = q?.body.messages[0].content.find(b => b.type === 'text');
  ok('la foto va como JPEG achicado, con tu aclaración y el prompt de nutricionista', img?.source.media_type === 'image/jpeg' && img.source.data.length > 50
    && /ternera/.test(txt?.text) && /nutricionista/.test(q.body.system));
  ok('las dos fotos van juntas en un solo pedido, avisando que son de la misma comida', q.body.messages[0].content.filter(b => b.type === 'image').length === 2
    && /Son 2 fotos de la misma comida/.test(txt?.text) && /no cuentes dos veces/.test(q.body.system));
  ok('muestra lo que vio Claude: 2 platos, 670 kcal, 40 g', await p.locator('.sheet .item input[data-k="kcal"]').count() === 2
    && /670 kcal · 40 g/.test(await p.locator('#totalIA').innerText()) && /aceite/.test(await p.locator('.sheet').innerText()));
  await p.locator('.sheet input[data-k="kcal"][data-i="1"]').fill('250');
  ok('se pueden corregir los números antes de guardar', /700 kcal · 40 g/.test(await p.locator('#totalIA').innerText()));
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  const hoy = await p.evaluate(d => window.__prime.S.comidas[d], HOY_FIJO);
  ok('se guarda como una comida con su detalle: el día suma 1.300 kcal y 64 g', hoy.length === 2 && hoy[1].kcal === 700 && hoy[1].prot === 40
    && hoy[1].origen === 'foto' && hoy[1].detalle.length === 2 && /Comiste 1\.300 de/.test(await p.locator('.hero').first().innerText())
    && /64 g de proteína\s+faltan 66 g/.test(await p.locator('#view').innerText()));
  // A mano sin calorías: las calcula Claude con lo escrito
  respuesta = { status: 200, body: { ...respuesta.body, content: [{ type: 'text', text: JSON.stringify({ items: [
    { nombre: 'Tostadas con queso untable', porcion: '2 tostadas', kcal: 210, proteina_g: 8 },
    { nombre: 'Café con leche', porcion: '1 taza', kcal: 90, proteina_g: 5 }], nota: '', confianza: 'alta' }) }] } };
  const antes = pedidos.length;
  await p.locator('.cargar-c [data-act="cmano"]').click();
  ok('con clave y sin calorías, el botón es "Calcular"', (await p.locator('.sheet [data-x="o"]').innerText()) === 'Calcular');
  await p.locator('#cKcal').fill('100');
  ok('si ponés las calorías, vuelve a "Agregar"', (await p.locator('.sheet [data-x="o"]').innerText()) === 'Agregar');
  await p.locator('#cKcal').fill('');
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  ok('sin nombre no le pregunta nada a Claude', pedidos.length === antes && await p.locator('.sheet #cNombre').count() === 1);
  await p.locator('#cNombre').fill('2 tostadas con queso untable y café con leche');
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(1500);
  const qt = pedidos.at(-1), bloques = qt?.body.messages[0].content || [];
  ok('manda solo el texto a Claude Opus 5.5, sin foto', pedidos.length === antes + 1 && qt.body.model === 'claude-opus-5-5'
    && !bloques.some(b => b.type === 'image') && /Comí: 2 tostadas con queso untable y café con leche/.test(bloques[0]?.text)
    && /lo que la persona escribe/.test(qt.body.system));
  ok('muestra lo que calcula Claude: 300 kcal, 13 g, y se puede corregir', /Lo que calcula Claude/.test(await p.locator('.sheet').innerText())
    && /300 kcal · 13 g/.test(await p.locator('#totalIA').innerText()));
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  const hoyT = await p.evaluate(d => window.__prime.S.comidas[d], HOY_FIJO);
  ok('se guarda con el nombre que escribiste y su detalle', hoyT.length === 3 && hoyT[2].nombre === '2 tostadas con queso untable y café con leche'
    && hoyT[2].kcal === 300 && hoyT[2].prot === 13 && hoyT[2].origen === 'texto' && hoyT[2].detalle.length === 2);
  // Errores claros
  respuesta = { status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } };
  const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.locator('[data-act="cgaleria"]').click()]);
  ok('"Elegir foto" no fuerza la cámara y deja elegir varias', (await fc2.element().getAttribute('capture')) === null && fc2.isMultiple());
  await fc2.setFiles(['a', 'b', 'c'].map(n => ({ name: n + '.png', mimeType: 'image/png', buffer: PNG }))); await p.waitForTimeout(400);
  ok('elegidas de a varias entran juntas', await p.locator('.sheet .fotos img').count() === 3);
  const [fc3] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.sheet [data-x="mg"]').click()]);
  await fc3.setFiles(['d', 'e'].map(n => ({ name: n + '.png', mimeType: 'image/png', buffer: PNG }))); await p.waitForTimeout(400);
  ok('nunca más de 4: la quinta no entra y ya no ofrece sumar', await p.locator('.sheet .fotos img').count() === 4
    && await p.locator('.sheet [data-x="mg"]').count() === 0 && /Hasta 4 fotos/.test(await p.locator('body').innerText()));
  await p.locator('.sheet .fotos [data-q="3"]').click(); await p.waitForTimeout(100);
  ok('una foto se puede sacar, y vuelve a ofrecer sumar', await p.locator('.sheet .fotos img').count() === 3 && await p.locator('.sheet [data-x="mg"]').count() === 1);
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(1200);
  ok('si la clave no sirve, lo dice y deja reintentar', /La clave de Anthropic no es válida/.test(await p.locator('body').innerText())
    && (await p.locator('.sheet [data-x="o"]').innerText()) === 'Reintentar');
  await p.locator('.sheet [data-x="c"]').click();
  await p.locator('[data-act="cborrar"][data-i="0"]').click(); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  ok('borrar una comida pide confirmación y la saca', (await p.evaluate(d => window.__prime.S.comidas[d].length, HOY_FIJO)) === 2);
  await p.locator('[data-act="cpeso"]').click(); await p.locator('#pPesoHoy').fill('72.8'); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  const S2 = await p.evaluate(() => window.__prime.S);
  ok('registrar el peso recalcula la meta', S2.perfil.peso === 72.8 && S2.pesos[HOY_FIJO] === 72.8 && /de 1\.870$/.test((await p.locator('.hero').first().innerText()).trim()));
  const resp = await p.evaluate(() => {
    const P = window.__prime, base = JSON.parse(JSON.stringify(P.S)), r = [];
    for (const extra of [{}, { comidas: { '2026-10-14': [{ nombre: 'x', kcal: -1, prot: 0 }] } }, { pesos: { hoy: 70 } }, { perfil: 'yo' }])
      try { P.prepararRespaldo(JSON.stringify({ ...base, ...extra })); r.push('ok'); } catch (e) { r.push('no'); }
    return r.join();
  });
  ok('el respaldo trae comidas, pesos y perfil, y rechaza los rotos (' + resp + ')', resp === 'ok,no,no,no');
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
});

seccion('== 32. Reflexión de la mañana y de la tarde ==', async () => {
{
  const marks = { '2026-09-03': { hA: 'green', hB: 'yellow' }, '2026-10-13': { hA: 'green', hB: 'green' } };
  const L = cargarLogica(estado({ marks }));
  const dias = Array.from({ length: 400 }, (_, i) => L.iso(new Date(2026, 9, 1 + i)));
  const turnos = dias.flatMap(d => [L.fraseDelDia(d), L.fraseDelDia(d, true)]);
  ok('16 frases: las 6 de antes y 10 nuevas sobre la disciplina', L.REFLEXIONES.length === 16 && new Set(L.REFLEXIONES.map(f => f.t)).size === 16);
  ok('cada día la de la mañana y la de la tarde son distintas, y nunca se repite la anterior', turnos.every((f, i) => i === 0 || f !== turnos[i - 1]));
  const inicio = dias.findIndex(d => Math.round(new Date(d + 'T00:00').getTime() / 864e5) * 2 % 16 === 0);
  const mazo = turnos.slice(inicio * 2, inicio * 2 + 16);
  ok('en orden aleatorio y sin repetir hasta pasar por las 16 (8 días)', new Set(mazo).size === 16
    && mazo.map(f => L.REFLEXIONES.indexOf(f)).join() !== [...Array(16).keys()].join());
  ok('es la misma frase si se vuelve a abrir el mismo día', L.fraseDelDia('2026-10-14', true) === L.fraseDelDia('2026-10-14', true));
  ok('siguen la de la disciplina, la de quedarse quieto y la de Aristóteles', L.REFLEXIONES.some(f => /cada año termina igual/.test(f.t))
    && L.REFLEXIONES.some(f => /quedarte en el mismo lugar duele más que avanzar/.test(f.t))
    && L.REFLEXIONES.some(f => /La calidad no es un acto, es un hábito/.test(f.t) && /Aristóteles/.test(f.de)));
  ok('lo que se está cocinando: cuenta los verdes y desde cuándo', JSON.stringify(L.loQueSeCocina(estado({ marks }))) === '{"verdes":3,"desde":"2026-09-03"}'
    && L.loQueSeCocina(estado()).verdes === 0);

  const { p, c: ctx, errs } = await abrirEn(HOY_FIJO, estado({ marks }));
  const [manana, tarde] = await p.evaluate(d => [window.__prime.fraseDelDia(d).t, window.__prime.fraseDelDia(d, true).t], HOY_FIJO);
  ok('a las 12 Hoy muestra la reflexión de la mañana', (await p.locator('.cita p').innerText()) === manana);
  await p.locator('.cita').click(); await p.waitForTimeout(100);
  ok('tocándola se ven las 16, con las dos de hoy marcadas', await p.locator('.sheet blockquote').count() === 16
    && await p.locator('.sheet blockquote.hoy').count() === 2 && /Hoy a la mañana/.test(await p.locator('.sheet').innerText())
    && /Hoy a la tarde/.test(await p.locator('.sheet').innerText()));
  ok('y lo acumulado: 3 veces en verde desde el 3 de septiembre', /3 veces en verde desde el 3 de septiembre/.test(await p.locator('.sheet .cocina').innerText()));
  await p.locator('.sheet [data-x="c"]').click(); await p.waitForTimeout(100);
  ok('"Seguir" la cierra', await p.locator('.sheet').count() === 0);
  await ctx.clock.setFixedTime(new Date(HOY_FIJO + 'T15:00:00'));
  await p.evaluate(() => window.__prime.render()); await p.waitForTimeout(100);
  ok('desde las 14 cambia a la de la tarde, que es otra', (await p.locator('.cita p').innerText()) === tarde && tarde !== manana);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
}
});

seccion('== 33. Comidas: tipo, aviso de las 22, editar, frecuentes e historial ==', async () => {
{
  const L = cargarLogica(estado());
  ok('el tipo sale de la hora: desayuno hasta las 11, almuerzo hasta 16:30, merienda hasta 20:30, después cena',
    ['08:30', '10:59', '11:00', '16:29', '16:30', '20:29', '20:30', '02:00'].map(L.tipoPorHora).join() === 'desayuno,desayuno,almuerzo,almuerzo,merienda,merienda,cena,cena'
    && L.tipoPorHora('') === null);
  ok('el tipo elegido manda sobre la hora, y sin hora ni tipo es colación', L.tipoDe({ hora: '13:47', tipo: 'desayuno' }) === 'desayuno'
    && L.tipoDe({ hora: '13:47' }) === 'almuerzo' && L.tipoDe({}) === 'colacion' && L.tipoDe({ hora: '9:00', tipo: 'brunch' }) === 'colacion');
  ok('faltan las que no se cargaron; la colación no cuenta', L.faltanComidas([{ hora: '08:30' }, { hora: '13:40' }, { tipo: 'colacion' }]).join() === 'merienda,cena'
    && L.faltanComidas(undefined).length === 4 && L.nombresComidas(['desayuno', 'merienda', 'cena']) === 'el desayuno, la merienda y la cena');
  const com = { '2026-10-14': [{ hora: '08:30' }, { hora: '13:40' }] };
  const plan = L.planAvisoComidas(com, new Date(2026, 9, 14, 15, 0), 3, '22:00');
  ok('a las 22 avisa qué falta hoy; los días que vienen, que no hay nada cargado', plan.length === 3 && plan[0].id === 500000
    && plan[0].title === 'Falta cargar la merienda y la cena' && plan[0].at.getHours() === 22 && plan[1].title === 'No cargaste ninguna comida hoy'
    && plan.every(a => a.canal === 'comidas'));
  ok('con las cuatro cargadas, o pasada la hora, hoy no avisa', L.planAvisoComidas({ '2026-10-14': ['08:00', '13:00', '18:00', '21:00'].map(hora => ({ hora })) },
      new Date(2026, 9, 14, 21, 30), 1, '22:00').length === 0 && L.planAvisoComidas(com, new Date(2026, 9, 14, 22, 30), 1, '22:00').length === 0
    && L.planAvisoComidas(com, new Date(2026, 9, 14, 8, 0), 14, 'no').length === 0);

  const yo = { sexo: 'h', edad: 39, altura: 164, peso: 72.2, pesoMeta: 70, ritmo: 0.5, actividad: 1.55 };
  const st = { ...estado(), perfil: yo, comidas: {
    [HOY_FIJO]: [{ id: 'a', hora: '08:30', nombre: 'Café con leche y 2 huevos', kcal: 350, prot: 21 },
                 { id: 'b', hora: '13:40', nombre: 'Fideos con pollo', kcal: 535, prot: 28 }],
    '2026-10-13': [{ id: 'c', hora: '08:32', nombre: 'Café', kcal: 350, prot: 21 }, { id: 'd', hora: '13:33', nombre: 'Sanguche', kcal: 402, prot: 27 },
                   { id: 'e', hora: '19:53', nombre: 'Jugo y nueces', kcal: 317, prot: 7 }, { id: 'f', hora: '22:06', nombre: 'Pizza', kcal: 735, prot: 35 }],
    '2026-10-12': [{ id: 'g', hora: '12:19', nombre: 'Tostado', kcal: 366, prot: 15 }] } };
  const { p, c: ctx, errs } = await abrirEn(HOY_FIJO, st);
  const S = () => p.evaluate(() => window.__prime.S);
  ok('a las 12 no hay alerta de comidas', await p.locator('.alerta-comidas').count() === 0);
  await ir(p, 'comida');
  ok('las cuatro comidas a la vista, con lo cargado en su lugar y un + en lo que falta', (await p.locator('.momento').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join('|') === 'Desayuno 350 kcal · 21 g Café con leche y 2 huevos ✕|Almuerzo 535 kcal · 28 g Fideos con pollo ✕|Merienda +|Cena +');
  // Editar
  await p.locator('[data-act="ceditar"][data-i="0"]').click(); await p.waitForTimeout(100);
  ok('tocar una comida la abre para editar', (await p.locator('#eNombre').inputValue()) === 'Café con leche y 2 huevos' && (await p.locator('#eTipo').inputValue()) === 'desayuno');
  await p.locator('#eKcal').fill('380'); await p.locator('#eFrec').check();
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  let s = await S();
  ok('guarda los cambios y la suma a frecuentes como desayuno', s.comidas[HOY_FIJO][0].kcal === 380 && s.comidas[HOY_FIJO][0].tipo === 'desayuno'
    && s.frecuentes.length === 1 && s.frecuentes[0].tipo === 'desayuno' && s.frecuentes[0].kcal === 380);
  ok('a las 12 no muestra el desayuno frecuente (es hora de almuerzo)', await p.locator('#view [data-act="cfrec"]').count() === 0
    && /Comidas frecuentes\s+1 guardadas/.test(await p.locator('[data-act="cfrecs"]').innerText()));
  // Frecuentes: un toque y queda cargada
  await p.locator('[data-act="cfrecs"]').click(); await p.waitForTimeout(100);
  await p.locator('.sheet [data-act="cfrec"]').click(); await p.waitForTimeout(150);
  s = await S();
  ok('una frecuente se carga con un toque, como desayuno aunque sean las 12', s.comidas[HOY_FIJO].length === 3
    && s.comidas[HOY_FIJO][2].tipo === 'desayuno' && s.comidas[HOY_FIJO][2].origen === 'frecuente' && s.comidas[HOY_FIJO][2].kcal === 380);
  await p.locator('[data-act="cfrecs"]').click(); await p.waitForTimeout(100);
  await p.locator('.sheet [data-q]').click(); await p.waitForTimeout(100);
  ok('y se puede sacar de frecuentes', (await S()).frecuentes.length === 0);
  await p.locator('.sheet [data-x="c"]').click(); await p.waitForTimeout(100);
  // A mano con tipo y frecuente
  await p.locator('.cargar-c [data-act="cmano"]').click(); await p.waitForTimeout(100);
  ok('a mano propone el tipo por la hora', (await p.locator('#cTipo').inputValue()) === 'almuerzo');
  await p.locator('#cNombre').fill('Yogur con granola'); await p.locator('#cTipo').selectOption('merienda');
  await p.locator('#cKcal').fill('250'); await p.locator('#cProt').fill('15'); await p.locator('#cFrec').check();
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  s = await S();
  ok('a mano se guarda con el tipo elegido y como frecuente', s.comidas[HOY_FIJO][3].tipo === 'merienda' && s.frecuentes.length === 1 && s.frecuentes[0].nombre === 'Yogur con granola');
  // Historial
  await p.locator('.sem [data-d="2026-10-13"]').click(); await p.waitForTimeout(100);
  ok('tocar un día de la semana muestra lo que comiste ese día', await p.locator('.sheet .comida').count() === 4
    && /1\.804 kcal de 1\.860/.test(await p.locator('.sheet').innerText()));
  await p.locator('.sheet [data-x="ant"]').click(); await p.waitForTimeout(100);
  ok('‹ va al día anterior', /lun 12 oct/.test(await p.locator('.sheet .mnav b').textContent()) && await p.locator('.sheet .comida').count() === 1
    && /Sin cargar: el desayuno, la merienda y la cena/.test(await p.locator('.sheet').innerText()));
  ok('y no deja ir antes del primer día con comidas', await p.locator('.sheet [data-x="ant"]').isDisabled());
  await p.locator('.sheet [data-x="sig"]').click(); await p.waitForTimeout(100);
  await p.locator('.sheet [data-x="a"]').click(); await p.waitForTimeout(100);
  ok('se puede agregar algo a un día pasado', /Agregar al mar 13 oct/.test(await p.locator('.sheet h3').innerText()));
  await p.locator('#cNombre').fill('1 mandarina'); await p.locator('#cTipo').selectOption('colacion'); await p.locator('#cKcal').fill('48');
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  s = await S();
  const m13 = s.comidas['2026-10-13'][4];
  ok('queda en ese día, sin hora y como colación, y vuelve al día', m13.nombre === '1 mandarina' && m13.tipo === 'colacion' && m13.hora === undefined
    && await p.locator('.sheet .comida').count() === 5);
  await p.locator('.sheet [data-act="ceditar"]').first().click(); await p.waitForTimeout(100);
  ok('desde el historial también se edita', (await p.locator('#eNombre').inputValue()) === 'Café');
  await p.locator('.sheet [data-x="b"]').click(); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  ok('y se borra, volviendo al día', (await S()).comidas['2026-10-13'].length === 4 && await p.locator('.sheet .comida').count() === 4);
  await p.locator('.sheet [data-x="c"]').click(); await p.waitForTimeout(100);
  // Aviso de las 22
  await ctx.clock.setFixedTime(new Date(HOY_FIJO + 'T22:30:00'));
  await ir(p, 'hoy');
  ok('a las 22:30 Hoy avisa que falta la cena', /Falta cargar la cena\./.test(await p.locator('.alerta-comidas').innerText()));
  await p.locator('.alerta-comidas [data-act="irComida"]').click(); await p.waitForTimeout(100);
  ok('y lleva a Comida, donde la cena tiene el + para cargarla', await p.locator('nav button[data-tab="comida"][aria-current="true"]').count() === 1
    && await p.locator('.momento', { hasText: 'Cena' }).locator('.mas').count() === 1);
  await p.locator('.cargar-c [data-act="cmano"]').click();
  ok('a esa hora propone cena', (await p.locator('#cTipo').inputValue()) === 'cena');
  await p.locator('#cNombre').fill('Pollo con ensalada'); await p.locator('#cKcal').fill('500'); await p.locator('#cProt').fill('45');
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  ok('con la cena cargada, el + se va', await p.locator('.momento', { hasText: 'Cena' }).locator('.mas').count() === 0);
  await ir(p, 'hoy');
  ok('y en Hoy la alerta también', await p.locator('.alerta-comidas').count() === 0);
  await ir(p, 'mas');
  const avisoC = () => p.locator('[data-act="caviso"]').innerText();
  ok('Más dice a qué hora avisa', /A las 22:00, si falta cargar alguna/.test(await avisoC()));
  await p.locator('[data-act="caviso"]').click(); await p.locator('#aHora').fill('23:00'); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  ok('la hora del aviso se cambia', (await S()).settings.avisoComidas === '23:00' && /A las 23:00/.test(await avisoC()));
  await p.locator('[data-act="caviso"]').click(); await p.locator('.sheet [data-x="n"]').click(); await p.waitForTimeout(100);
  ok('y se puede apagar', (await S()).settings.avisoComidas === 'no' && /Sin aviso/.test(await avisoC()));
  const resp = await p.evaluate(() => {
    const P = window.__prime, base = JSON.parse(JSON.stringify(P.S)), r = [];
    for (const extra of [{}, { comidas: { '2026-10-14': [{ nombre: 'x', kcal: 1, prot: 0, tipo: 'brunch' }] } }, { frecuentes: [{ nombre: 'x', kcal: 1, prot: 0 }] }, { frecuentes: {} }])
      try { P.prepararRespaldo(JSON.stringify({ ...base, ...extra })); r.push('ok'); } catch (e) { r.push('no'); }
    return r.join();
  });
  ok('el respaldo trae tipos y frecuentes, y rechaza los rotos (' + resp + ')', resp === 'ok,no,no,no');
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await ctx.close();

  // En la app: el aviso de las 22 va como notificación del celular
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c2.clock.setFixedTime(new Date(HOY_FIJO + 'T15:00:00'));
  await c2.addInitScript(s => localStorage.setItem('miPrime.v1', s), JSON.stringify({ ...st, frecuentes: [] }));
  await c2.addInitScript(() => {
    window.__llamadas = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
      nativePromise: async (plugin, metodo, op = {}) => {
        window.__llamadas.push({ plugin, metodo, op: JSON.parse(JSON.stringify(op)) });
        if (metodo === 'checkPermissions') return { display: 'granted' };
        if (metodo === 'getPending') return { notifications: [] };
        if (metodo === 'isHealthAvailable') return { available: false };
        return {};
      } };
  });
  const p2 = await c2.newPage(); p2.setDefaultTimeout(5000);
  const errs2 = []; p2.on('pageerror', e => errs2.push(String(e)));
  await p2.goto(URL); await p2.waitForTimeout(1200);
  const ll = await p2.evaluate(() => window.__llamadas);
  const ag = ll.filter(l => l.metodo === 'schedule').at(-1)?.op.notifications || [];
  const hoy22 = ag.find(n => n.id === 500000);
  ok('en la app programa el aviso de hoy a las 22 con lo que falta, en el canal "Comidas"', hoy22?.title === 'Falta cargar la merienda y la cena'
    && hoy22.channelId === 'comidas' && hoy22.schedule.at === await p2.evaluate(() => new Date(2026, 9, 14, 22, 0).toISOString())
    && ll.some(l => l.metodo === 'createChannel' && l.op.id === 'comidas'));
  ok('y uno por día para las dos semanas que vienen', ag.filter(n => n.channelId === 'comidas').length === 14);
  ok('sin errores de página: ' + JSON.stringify(errs2), errs2.length === 0);
  await c2.close();
}
});

seccion('== 34. Hábitos con meta: sí o no ==', async () => {
{
  const st = estado({ habits: [{ id: 'hE', name: 'Ejercicio', order: 0, hora: '19:00', goal: { unidad: 'series', piso: 5, meta: 9, sube: 3, tope: 21, desde: '2026-09-28' } },
                               { id: 'hC', name: 'Caminar seguido', order: 1, goal: { unidad: 'min', piso: 6, meta: 10, sube: 5, tope: 45, desde: '2026-09-28' }, auto: { source: 'steps', threshold: 6000, near: 0.9 } }] });
  const { p, c: ctx, errs } = await abrirEn(HOY_FIJO, st);
  ok('con meta, Hoy muestra las series', /9 series/.test(await p.locator('.hab', { hasText: 'Ejercicio' }).innerText()));
  await ir(p, 'mas');
  await p.locator('[data-act="editH"][data-h="hE"]').click(); await p.waitForTimeout(100);
  ok('Editar hábito ofrece medir con meta, tildado', await p.locator('#eg').isChecked() && /9 series/.test(await p.locator('.sheet').innerText()));
  await p.locator('#eg').uncheck(); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  let h = (await p.evaluate(() => window.__prime.S)).habits[0];
  ok('destildado, pasa a sí o no y la meta queda guardada', !h.goal && h.metaGuardada?.meta === 9);
  await ir(p, 'hoy');
  ok('y en Hoy ya no pide series', !/series/.test(await p.locator('.hab', { hasText: 'Ejercicio' }).innerText()));
  await ir(p, 'mas');
  await p.locator('[data-act="editH"][data-h="hE"]').click(); await p.waitForTimeout(100);
  await p.locator('#eg').check(); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  h = (await p.evaluate(() => window.__prime.S)).habits[0];
  ok('volver a tildarlo recupera la meta', h.goal?.meta === 9 && !h.metaGuardada);
  await p.locator('[data-act="editH"][data-h="hC"]').click(); await p.waitForTimeout(100);
  ok('el de pasos no ofrece la opción (se mide en pasos)', await p.locator('#eg').count() === 0);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
}
});

seccion('== 35. Cintura ==', async () => {
{
  const L = cargarLogica(estado());
  ok('95 cm con 164 de altura: cintura/altura 0,58; lo sano es menos de 82 cm', JSON.stringify(L.cinturaAltura(95, 164)) === '{"ratio":0.58,"sana":82}'
    && L.cinturaAltura(undefined, 164) === null);
  const mc = L.metaCintura({ '2026-10-18': 95 }, 164, 0.5);
  ok('meta de cintura: 82 cm, faltan 13; a 0,45 cm por semana llega el 9 de mayo, con una etapa en 90 cm el 10 de enero: ' + JSON.stringify(mc),
    mc.objetivo === 82 && mc.faltan === 13 && !mc.medido && mc.porSemana === 0.45 && mc.fecha === '2027-05-09'
    && mc.hito.cm === 90 && mc.hito.fecha === '2027-01-10');
  const medida = L.metaCintura({ '2026-09-20': 97, '2026-10-18': 95 }, 164, 0.5);
  ok('con dos semanas de medidas usa lo que viene bajando (0,5 cm por semana)', medida.medido && medida.porSemana === 0.5 && medida.fecha === '2027-04-18');
  ok('si baja demasiado rápido no promete más de 0,75 cm por semana', L.metaCintura({ '2026-10-04': 97, '2026-10-18': 95 }, 164, 0.5).porSemana === 0.75);
  ok('si no bajó, sigue con el ritmo de peso', L.metaCintura({ '2026-09-20': 95, '2026-10-18': 96 }, 164, 0.25).porSemana === 0.23
    && !L.metaCintura({ '2026-09-20': 95, '2026-10-18': 96 }, 164, 0.25).medido);
  ok('debajo de media altura ya llegó', L.metaCintura({ '2026-10-18': 81 }, 164, 0.5).llego === true && L.metaCintura({}, 164, 0.5) === null);
  ok('el cambio se cuenta desde la primera medida', JSON.stringify(L.cambioCintura({ '2026-10-21': 95.5, '2026-10-07': 97, '2026-10-14': 96 })) === '{"desde":"2026-10-07","cambio":-1.5}'
    && L.cambioCintura({ '2026-10-07': 97 }) === null && L.cambioCintura(undefined) === null);

  const yo = { sexo: 'h', edad: 39, altura: 164, peso: 72.2, pesoMeta: 70, ritmo: 0.5, actividad: 1.55 };
  const { p, c: ctx, errs } = await abrirEn(HOY_FIJO, { ...estado(), perfil: yo });
  await ir(p, 'comida');
  const cuerpo = async () => (await p.locator('.vs > div').nth(1).innerText()).replace(/\s+/g, ' ');
  ok('sin cintura cargada, dice que falta medir', (await cuerpo()) === 'Cintura — sin medir');
  await p.locator('[data-act="cpeso"]').click();
  await p.locator('#pCintura').fill('20'); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  ok('una cintura rara no se guarda', await p.locator('.sheet #pCintura').count() === 1);
  await p.locator('#pCintura').fill('95'); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  let S = await p.evaluate(() => window.__prime.S);
  ok('se registra con el peso: 95 cm hoy', S.perfil.cintura === 95 && S.cinturas[HOY_FIJO] === 95 && S.pesos[HOY_FIJO] === 72.2);
  ok('y se ve cuánto falta para la meta: ' + await cuerpo(), (await cuerpo()) === 'Cintura 95 cm faltan 13 para 82');
  await p.locator('[data-act="cpeso"]').click();
  ok('la próxima vez muestra la última de referencia y arranca vacía', (await p.locator('#pCintura').getAttribute('placeholder')) === 'Última: 95'
    && (await p.locator('#pCintura').inputValue()) === '');
  await p.locator('#pPesoHoy').fill('72'); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  S = await p.evaluate(() => window.__prime.S);
  ok('si se deja vacía, solo cambia el peso', S.perfil.peso === 72 && S.perfil.cintura === 95 && Object.keys(S.cinturas).length === 1);
  const resp = await p.evaluate(() => {
    const P = window.__prime, base = JSON.parse(JSON.stringify(P.S)), r = [];
    for (const extra of [{}, { cinturas: { '2026-10-14': -3 } }, { cinturas: { hoy: 90 } }])
      try { P.prepararRespaldo(JSON.stringify({ ...base, ...extra })); r.push('ok'); } catch (e) { r.push('no'); }
    return r.join();
  });
  ok('el respaldo trae las cinturas y rechaza las rotas (' + resp + ')', resp === 'ok,no,no');
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
}
});

seccion('== 37. 2026 cerrado y 2027 de cero ==', async () => {
{
  // Martes 5/1/2027. Diciembre: Leer en verde del 14 al 31 (días hábiles); Meditar en amarillo el 30 y el 31.
  const marks = {}, habiles = ['14','15','16','17','18','21','22','23','24','28','29','30','31'];
  for (const d of habiles) marks['2026-12-' + d] = { hA: 'green', hB: +d >= 30 ? 'yellow' : 'green', hV: 'yellow' };
  marks['2027-01-04'] = { hA: 'green' };
  const habits = [{ id: 'hA', name: 'Leer', order: 0, hora: '23:30' }, { id: 'hB', name: 'Meditar', order: 1, hora: '07:15' },
    { id: 'hV', name: 'Vencimientos al día', order: 2, auto: { source: 'finanzas', regla: 'vencimientos', desde: '2026-12-01' } }];
  const st = { ...estado({ createdAt: '2026-12-01', lastClosed: '2026-12-31', marks, habits }), finanzas: { ingresos: [{ id: 'i', nombre: 'Sueldo', monto: 10 }] },
    pasos: { '2026-12-14': 9000, '2026-12-15': 11000 }, pesos: { '2026-12-01': 73, '2026-12-28': 71.5 } };
  const { p, c, errs } = await abrirEn('2027-01-05', st);
  ok('los hábitos de finanzas ya no se muestran ni se cuentan', !(await p.locator('#app').innerText()).includes('Vencimientos') && /0 de 3/.test(await p.locator('.arco').getAttribute('aria-label')));
  const r = await p.evaluate(() => { const P = window.__prime; return { leer: P.streak('hA'), antes: P.prevDay('2027-01-04', 'hB'), riesgo: P.atRisk().length, finde: P.getMark('2026-12-31', 'hV') }; });
  ok('la racha arranca el 1 de enero: 1 día, aunque diciembre venía en verde (obtuvo ' + r.leer + ')', r.leer === 1);
  ok('los amarillos de diciembre no cuentan para la regla de los dos seguidos', !r.antes && r.riesgo === 0);
  ok('las marcas y los datos de finanzas quedan guardados', r.finde === 'yellow' && (await p.evaluate(() => window.__prime.S.finanzas.ingresos[0].monto)) === 10);
  ok('en la tira de la semana, lo de este año se toca', await p.locator('.tira [data-d="2027-01-04"]').isEnabled() && await p.locator('.tira [data-d="2027-01-06"]').isDisabled());
  await ir(p, 'anio');
  ok('Año tiene 2026 (lo que pasó) y 2027 (en marcha)', (await p.locator('.anios button').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join() === '2026 lo que pasó,2027 en marcha');
  ok('abre en 2027, el día 5', /Día 5/.test(await p.locator('.anillo').textContent()) && await p.locator('.cerrado').count() === 0);
  ok('enero es el primer mes: no se va para atrás', await p.locator('[data-act="prevM"]').isDisabled());
  await p.locator('[data-act="anio"][data-y="2026"]').click(); await p.waitForTimeout(150);
  const v = (await p.locator('#view').innerText()).replace(/\s+/g, ' ');
  ok('2026: las victorias sin las de finanzas (24), el peso y el mejor día de pasos', /24 victorias en 2026/.test(v.replace(/(\d+) ?victorias/, '$1 victorias')) && /73 → 71,5 kg/.test(v) && /11\.000, el 15 de diciembre/.test(v));
  await p.locator('.cerrado summary').click(); await p.waitForTimeout(100);
  ok('la rueda de 2026 trae los 2 hábitos de ese año: TikTok recién empieza', await p.locator('.cerrado .cell').count() === 62);
  await p.locator('.cerrado .cell[data-d="2026-12-30"][data-h="hB"]').click({ force: true }); await p.waitForTimeout(100);
  ok('2026 es para mirar: tocar un día no abre nada', await p.locator('.opt').count() === 0);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
{
  // El 1 de enero a la mañana: feriado, todo en cero
  const { p, c } = await abrirEn('2027-01-01', estado({ createdAt: '2026-12-01', lastClosed: '2026-12-31', marks: { '2026-12-31': { hA: 'yellow' } } }));
  ok('el 1/1 dice "Día 1 de 365" y no arrastra lo de ayer', /Día 1 de 365/.test(await p.locator('.cielo h1').innerText()) && await p.locator('.pend').count() === 0 && await p.locator('.hab .warn').count() === 0);
  ok('los días de 2026 de esa semana no se tocan', await p.locator('.tira [data-d="2026-12-31"]').isDisabled());
  await ir(p, 'anio');
  ok('y Año dice "empieza hoy", sin porcentaje inventado', /empieza hoy/.test(await p.locator('.anios').innerText()) && (await p.locator('.datos b').first().innerText()) === '—');
  await c.close();
}
});

seccion('== 38. Los pasos son obligatorios todos los días ==', async () => {
{
  const habits = [{ ...CAMINAR, hora: '19:00' }, { id: 'hA', name: 'Leer', order: 1, hora: '19:00' }];
  const T = { ...estado({ createdAt: '2026-12-01', habits, marks: {} }), pasos: { '2026-12-26': 12000, '2027-01-01': 8200, '2027-01-02': 9000, '2027-01-03': 3000 } };
  T.settings.metaPasos = 8000;
  const L = cargarLogica(T), [pasos, leer] = T.habits;
  ok('desde 2027 los pasos no tienen día libre: ni sábado, ni domingo, ni feriado', ['2027-01-01', '2027-01-02', '2027-01-03', '2027-02-08'].every(d => L.esLibre(d) && !L.esLibrePara(pasos, d)));
  ok('el resto de los hábitos sí, y lo de 2026 queda como se midió', L.esLibrePara(leer, '2027-01-02') && L.esLibrePara(pasos, '2026-12-26'));
  ok('llegar a la meta un feriado o un sábado lo marca en verde: ' + T.pasos['2027-01-02'], L.marcarPorPasos(T, '2027-01-04').join() === '2027-01-01,2027-01-02');
  ok('y quedarse corto un domingo se propone en amarillo', L.planStepImport(T, T.pasos, '2027-01-04').map(x => x.date + ':' + x.to).join() === '2027-01-03:yellow');
  const sem = L.resumenPasos(T.pasos, '2027-01-01', '2027-01-03', 8000, '2027-01-04', L.pasosSinMeta);
  ok('los tres días cuentan para la meta: 2 de 3', sem.conMeta === 2 && sem.habiles === 3);
  const av = L.planAvisos(T.habits, new Date(2027, 0, 8, 12, 0), 4, new Set()).map(a => L.iso(a.at).slice(8) + ' ' + a.title);
  ok('los avisos: viernes y lunes los dos, el fin de semana solo los pasos: ' + av.join(' / '), av.join() === '08 Caminar seguido · Leer,09 Caminar seguido,10 Caminar seguido,11 Caminar seguido · Leer');
  const ics = L.generarICS(T.habits, '2027-01-04', 'u', [], new Date(), 'America/Argentina/Buenos_Aires');
  ok('en el calendario, el de los pasos es de todos los días y el otro de lunes a viernes', /19:?00-pasos@mi-prime[\s\S]*?RRULE:FREQ=DAILY/.test(ics) && /mi-prime-1900@mi-prime[\s\S]*?BYDAY=MO,TU,WE,TH,FR/.test(ics));
}
{
  // Lunes 4/1/2027: el finde se cerró solo
  const st = { ...estado({ createdAt: '2026-12-01', lastClosed: '2027-01-01', habits: [CAMINAR, { id: 'hA', name: 'Leer', order: 1 }] }), pasos: { '2027-01-02': 9500 } };
  const { p, c, errs } = await abrirEn('2027-01-04', st);
  const r = await p.evaluate(() => { const P = window.__prime; return [P.getMark('2027-01-02', 'hA'), P.getMark('2027-01-03', 'hA'), P.getMark('2027-01-03', 'hP')]; });
  ok('al cerrarse el domingo, Leer queda libre y los pasos sin dato (' + r + ')', r.join() === 'blue,blue,nodata');
  ok('y el lunes avisa que ayer quedó 1 sin marcar', /Ayer quedó 1 hábito sin marcar/.test(await p.locator('.pend').innerText()));
  await p.locator('.pend [data-act="dia"]').click(); await p.waitForTimeout(100);
  ok('el domingo explica que solo los pasos son obligatorios', /Es fin de semana: solo los pasos son obligatorios/.test(await p.locator('.libre-l').innerText()));
  await ir(p, 'pasos');
  ok('Pasos dice que la meta es de todos los días', /Meta de todos los días: 8\.000 pasos/.test(await p.locator('#view').innerText()));
  await p.locator('[data-act="pmover"][data-n="-1"]').click(); await p.waitForTimeout(100);
  ok('la semana anterior: el sábado va en verde y cuenta', (await p.locator('.stats .stat b').nth(1).innerText()) === '1/1' && await p.locator('svg path[fill="var(--free)"]').count() === 0);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
{
  // Sábado 9/1: el viernes los pasos quedaron en amarillo
  const { p, c } = await abrirEn('2027-01-09', { ...estado({ createdAt: '2026-12-01', lastClosed: '2027-01-08', habits: [CAMINAR, { id: 'hA', name: 'Leer', order: 1 }],
    marks: { '2027-01-08': { hP: 'yellow', hA: 'yellow' } } }) });
  ok('un sábado, el aviso de no fallar dos veces es solo para los pasos', await p.locator('.hab .warn').count() === 1 && /Ayer quedó en amarillo/.test(await p.locator('.hab', { hasText: 'Caminar' }).innerText()));
  await c.close();
}
});

seccion('== 39. El hábito de TikTok se suma una sola vez ==', async () => {
{
  const TT = 'TikTok: 45 minutos máximo', hs = p => p.evaluate(() => window.__prime.S.habits.map(h => h.name + '|' + (h.hora || '')));
  const { p, c, errs } = await abrirEn('2027-01-05', estado({ createdAt: '2026-08-09', lastClosed: '2027-01-04' }));
  ok('se suma a las 22:30 a quien ya venía de 2026: ' + await hs(p), (await hs(p)).includes(TT + '|22:30') && (await p.locator('.hab').count()) === 3);
  const guardado = await p.evaluate(() => localStorage.getItem('miPrime.v1'));
  await c.close();
  const sin = JSON.parse(guardado); sin.habits = sin.habits.filter(h => h.name !== TT);
  const b = await abrirEn('2027-01-06', sin);
  ok('si lo borrás, no vuelve', !(await hs(b.p)).some(n => /TikTok/.test(n)));
  await b.c.close();
  const L = cargarLogica(estado());
  const con = (o, hoy) => { const s = { ...estado(), ...o }; L.arranque2027(s, hoy); return s.habits.filter(h => /tik/i.test(h.name)).length; };
  ok('a quien empieza en 2027 no se le suma, ni antes de 2027, ni si ya tenía uno', con({ createdAt: '2027-01-03' }, '2027-01-05') === 0 && con({}, '2026-12-31') === 0
    && con({ habits: [{ id: 'x', name: 'Menos Tik Tok', order: 0 }] }, '2027-01-05') === 1);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
}
});

seccion('== 36. Lo que gastás de verdad: cinta, calorías del celular, déficit y fin de semana ==', async () => {
{
  const perfil = { sexo: 'h', edad: 39, altura: 164, peso: 71.2, pesoMeta: 68, ritmo: 0.5, actividad: 1.55 };
  const L = cargarLogica(estado());
  ok('la cinta: 6 min caminando a 5 + 15 trotando a 6 con 4 % son unas 183 kcal, 32 por la inclinación; 21 en plano a 5, unas 88',
    JSON.stringify(L.kcalCinta(71.2, { inc: 4, cam: { min: 6, vel: 5 }, tro: { min: 15, vel: 6 } })) === '{"total":183,"extra":32}'
    && JSON.stringify(L.kcalCinta(71.2, { inc: 0, cam: { min: 21, vel: 5 } })) === '{"total":88,"extra":0}');
  const S1 = { perfil, comidas: { '2026-11-06': [{ kcal: 2206, prot: 125 }], '2026-11-07': [{ kcal: 2300, prot: 110 }] },
    gasto: { '2026-11-06': { total: 1831 }, '2026-11-07': { activas: 642, total: null } }, cinta: { '2026-11-07': [{ id: 'a', inc: 4, cam: { min: 6, vel: 5 }, tro: { min: 15, vel: 6 } }] } };
  delete S1.gasto['2026-11-07'].total;
  ok('el gasto del día: lo de Samsung Health a mano más la digestión; o reposo + actividad del celular + digestión + inclinación',
    L.gastoDelDia(S1, '2026-11-06').total === 2052 && L.gastoDelDia(S1, '2026-11-07').total === 2451 && L.gastoDelDia(S1, '2026-11-05') === null);
  const S3 = { perfil, comidas: { '2026-11-08': [{ kcal: 935, prot: 92 }] }, gasto: { '2026-11-08': { activas: 394 } } };
  ok('a media tarde: gasto 2.035 y déficit parcial de 1.100; si llega a la meta de 1.850, cierra con unas 276 de déficit',
    L.gastoDelDia(S3, '2026-11-08').total === 2035 && JSON.stringify(L.deficitAlCerrar(S3, '2026-11-08')) === '{"meta":1850,"gasto":2126,"deficit":276}');
  ok('con 2.300 el domingo, cerraría con 129 de más; si ya comió la meta, no hay proyección',
    L.deficitAlCerrar({ ...S3, perfil: { ...perfil, finde: 2300 } }, '2026-11-08').deficit === -129
    && L.deficitAlCerrar({ ...S3, comidas: { '2026-11-08': [{ kcal: 1900, prot: 1 }] } }, '2026-11-08') === null);
  ok('la semana suma lo comido contra lo gastado en los días con los dos datos', JSON.stringify(L.balanceSemana(S1, '2026-11-07').dias.map(d => d.fecha)) === '["2026-11-06","2026-11-07"]'
    && L.balanceSemana(S1, '2026-11-07').deficit === -3);
  ok('con 2.300 el fin de semana, de lunes a viernes sigue en 1.850 y el ritmo baja a 0,38 kg por semana',
    L.metaDelDia({ ...perfil, finde: 2300 }, '2026-11-09') === 1850 && L.metaDelDia({ ...perfil, finde: 2300 }, '2026-11-07') === 2300 && L.metaDelDia(perfil, '2026-11-09') === 1850
    && L.ritmoReal({ ...perfil, finde: 2300 }) === 0.38 && L.ritmoReal(perfil) === 0.5);
  const dias = ['2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-07','2026-11-08'];
  const S2 = { perfil, comidas: Object.fromEntries(dias.map(d => [d, [{ id: 'k' + d.slice(8), nombre: 'Comida', kcal: 2000, prot: 120, tipo: 'almuerzo' }]])),
    gasto: Object.fromEntries(dias.map(d => [d, { total: 1850 }])) };
  const cal = L.calibrarActividad(S2, '2026-11-09');
  ok('con 6 días de gasto real (2.050 por día), la actividad que lo explica es Liviana; con 0,25 kg por semana sigue en 1.850', cal.promedio === 2050 && cal.sugerida === 1.375
    && cal.distinta && cal.dias === 6 && cal.ritmo === 0.25 && cal.kcal === 1850);
  ok('con menos de 5 días, no sugiere', L.calibrarActividad({ ...S2, gasto: { '2026-11-08': { total: 1850 } } }, '2026-11-09') === null);

  // En la web
  const st = { ...estado({ lastClosed: '2026-11-08' }), perfil: { ...perfil, finde: 2300 },
    comidas: { ...S2.comidas, '2026-11-09': [{ id: 'c1', nombre: 'Almuerzo', kcal: 1000, prot: 60, tipo: 'almuerzo' }] }, gasto: S2.gasto };
  const { p, c, errs } = await abrirEn('2026-11-09', st);
  const S = () => p.evaluate(() => window.__prime.S), gasto = () => p.locator('.gasto-dia').evaluate(d => { d.querySelector('details').open = true; return d.innerText; });
  await ir(p, 'comida');
  ok('el lunes la meta es la de siempre: 1.850', (await p.locator('.hero').first().innerText()).replace(/\s+/g, ' ') === '850 kcal te quedan Comiste 1.000 de 1.850');
  ok('Tu cuerpo dice el ritmo con el fin de semana: unos 0,38 kg por semana', /Con tu meta bajás unos 0,38 kg por semana/.test(await p.locator('#view').innerText()));
  ok('sin dato de hoy, invita a cargar lo de Samsung Health; y sugiere la actividad que explica tu gasto real',
    /Cargá a la noche el «Total de calorías quemadas» de Samsung Health/.test(await gasto())
    && /En los últimos 6 días gastaste en promedio 2\.050 kcal,\s+y tu meta supone 2\.398\. La actividad que mejor lo explica es Liviana: con ella y 0,25 kg por semana\s+seguís comiendo 1\.850 kcal/.test(await gasto()));
  const abrir = () => p.locator('.gasto-dia details').evaluate(d => { d.open = true; });
  await abrir(); await p.locator('.gasto-dia [data-act="cgasto"]').click(); await p.locator('#gTotalSH').fill('2100'); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  ok('cargado el total de Samsung Health: gasto 2.200 (con la digestión) y déficit de 1.200', (await S()).gasto['2026-11-09'].total === 2100
    && /2\.200 kcal\s+gastaste hoy hasta ahora: Samsung Health 2\.100 \+ digestión 100/.test(await gasto()) && /déficit de 1\.200 kcal por ahora/.test(await gasto())
    && /Si a la noche llegás a tu meta de 1\.850 kcal, el día cierra con un déficit de unos 435 kcal \(con lo que te moviste hasta ahora\)/.test(await gasto())
    && /Esta semana \(1 día con datos\):\s+déficit de 1\.200 kcal/.test(await gasto()));
  await abrir(); await p.locator('.gasto-dia [data-act="cact"]').click(); await p.waitForTimeout(100);
  ok('usar la actividad sugerida no cambia las calorías: Liviana, 0,25 kg por semana y sigue en 1.850',
    (await S()).perfil.actividad === 1.375 && (await S()).perfil.ritmo === 0.25 && /de 1\.850$/.test((await p.locator('.hero').first().innerText()).replace(/\s+/g, ' ')));
  await p.locator('[data-act="cperfil"]').last().click();
  ok('el perfil tiene las calorías del fin de semana', await p.locator('#pFinde').inputValue() === '2300');
  await p.locator('#pFinde').fill(''); await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(100);
  ok('vacías, la meta es la misma todos los días', !('finde' in (await S()).perfil) && (await p.locator('.hero').first().innerText()).replace(/\s+/g, ' ') === '850 kcal te quedan Comiste 1.000 de 1.850');
  // La cinta, desde Pasos
  await ir(p, 'pasos');
  ok('Pasos tiene la cinta de hoy', /Sin sesiones hoy/.test(await p.locator('.cinta').innerText()));
  await p.locator('[data-act="cintaAgregar"]').click();
  await p.locator('#ciCamMin').fill('6'); await p.locator('#ciCamVel').fill('5'); await p.locator('#ciTroMin').fill('15'); await p.locator('#ciTroVel').fill('6'); await p.locator('#ciInc').fill('4');
  await p.locator('.sheet [data-x="o"]').click(); await p.waitForTimeout(150);
  ok('la sesión se ve con sus calorías y lo que suma la inclinación', /6 min caminando a 5 km\/h \+ 15 min trotando a 6 km\/h · 4 % de inclinación\s+unas 183 kcal; 32 por la inclinación, que el celular no ve/.test(await p.locator('.cinta').innerText())
    && (await S()).settings.cinta.inc === 4);
  await ir(p, 'comida');
  ok('y la inclinación suma al gasto del día', /2\.232 kcal\s+gastaste hoy hasta ahora: Samsung Health 2\.100 \+ digestión 100 \+ inclinación de la cinta 32/.test(await gasto()));
  await ir(p, 'pasos');
  await p.locator('.cinta [data-act="cintaBorrar"]').click(); await p.waitForTimeout(100);
  ok('la sesión se saca con la ✕', !(await S()).cinta?.['2026-11-09'] && /Sin sesiones hoy/.test(await p.locator('.cinta').innerText()));
  const resp = await p.evaluate(() => {
    const P = window.__prime, base = JSON.parse(JSON.stringify(P.S)), r = [];
    for (const extra of [{ gasto: { '2026-11-09': { activas: 400 } }, cinta: { '2026-11-09': [{ inc: 4, cam: { min: 20, vel: 5.5 } }] } },
                         { gasto: { '2026-11-09': { total: 'mucho' } } }, { cinta: { '2026-11-09': [{ inc: 4 }] } }, { cinta: { '2026-11-09': [{ inc: 40, cam: { min: 20, vel: 5 } }] } },
                         { perfil: { ...base.perfil, finde: 100 } }])
      try { P.prepararRespaldo(JSON.stringify({ ...base, ...extra })); r.push('ok'); } catch (e) { r.push('no'); }
    return r.join();
  });
  ok('el respaldo trae el gasto, la cinta y el fin de semana, y rechaza lo roto (' + resp + ')', resp === 'ok,no,no,no,no');
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
{
  // En la app de Android: las calorías de actividad llegan de Health Connect
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c.clock.setFixedTime(new Date('2026-11-09T21:00:00'));
  await c.addInitScript(s => localStorage.setItem('miPrime.v1', s), JSON.stringify({ ...estado({ lastClosed: '2026-11-08' }),
    perfil: { sexo: 'h', edad: 39, altura: 164, peso: 71.2, pesoMeta: 68, ritmo: 0.5, actividad: 1.55 }, comidas: { '2026-11-09': [{ id: 'c', nombre: 'Cena', kcal: 1800, prot: 120, tipo: 'cena' }] } }));
  await c.addInitScript(() => {
    window.__llamadas = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
      nativePromise: async (plugin, metodo, op = {}) => {
        window.__llamadas.push({ metodo, op: JSON.parse(JSON.stringify(op)) });
        if (metodo === 'isHealthAvailable') return { available: true };
        if (metodo === 'checkHealthPermissions' || metodo === 'requestHealthPermissions') return { permissions: { READ_STEPS: true, READ_ACTIVE_CALORIES: true } };
        if (metodo === 'queryAggregated' && op.dataType === 'active-calories')
          return { aggregatedData: [{ startDate: '2026-11-08T00:00:00', value: 420.4 }, { startDate: '2026-11-09T00:00:00', value: 380 }] };
        if (metodo === 'queryAggregated') return { aggregatedData: [{ startDate: '2026-11-09T00:00:00', value: 9500 }] };
        if (metodo === 'checkPermissions') return { display: 'granted' };
        if (metodo === 'getPending') return { notifications: [] };
        return {};
      } };
  });
  const p = await c.newPage(); p.setDefaultTimeout(5000);
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto(URL); await p.waitForTimeout(1200);
  const S = await p.evaluate(() => window.__prime.S);
  ok('con permiso, lee las calorías de actividad por día de Health Connect', S.gasto?.['2026-11-08']?.activas === 420 && S.gasto?.['2026-11-09']?.activas === 380
    && (await p.evaluate(() => window.__llamadas)).some(l => l.metodo === 'queryAggregated' && l.op.dataType === 'active-calories' && l.op.bucket === 'day'));
  await ir(p, 'comida');
  ok('y Comida muestra el gasto: reposo 1.547 + actividad 380 + digestión 180 = 2.107; déficit 307', await p.locator('.gasto-dia details').evaluate(d => d.open = true) && /2\.107 kcal\s+gastaste hoy hasta ahora: reposo 1\.547 \+ actividad 380 \+ digestión 180/.test(await p.locator('.gasto-dia').innerText())
    && /déficit de 307 kcal/.test(await p.locator('.gasto-dia').innerText()) && await p.locator('.gasto-dia [data-act="hcCal"]').count() === 1);
  ok('sin errores de página: ' + JSON.stringify(errs), errs.length === 0);
  await c.close();
}
});

await correrSecciones();

console.log('\n== 40. Capturas ==');
await page.locator('nav button[data-tab="hoy"]').click(); await page.waitForTimeout(300);
await page.screenshot({ path: resolve(HERE, 'shot-hoy.png') });
await page.locator('nav button[data-tab="anio"]').click(); await page.waitForTimeout(400);
await page.screenshot({ path: resolve(HERE, 'shot-anio.png'), fullPage: true });
await page.emulateMedia({ colorScheme: 'dark' });
await page.locator('nav button[data-tab="hoy"]').click(); await page.waitForTimeout(400);
await page.screenshot({ path: resolve(HERE, 'shot-dark.png') });
console.log('  capturas listas');

console.log(`\n===== ${pass} PASS · ${fail} FAIL =====`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);

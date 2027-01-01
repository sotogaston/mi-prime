# Mi Prime

Tus hábitos, tus pasos y lo que comés, día por día y año por año. PWA sin
backend, sin cuentas y sin base de datos: la app es un HTML y los datos viven en
el propio teléfono.

---

## Cómo usarla

**En el celular (la forma pensada):** publicala una vez siguiendo
[`PUBLICAR.md`](PUBLICAR.md), abrí la URL en Chrome y usá **⋮ → Instalar app**.
Queda con ícono propio en la pantalla de inicio, abre en pantalla completa y
funciona en modo avión.

**En la compu:** doble clic en `index.html`. Se abre en el navegador y funciona
igual, solo que sin caché offline (el service worker necesita http/https).

Los datos se guardan en el dispositivo donde marcás. Cada uno tiene su historial
por separado: para moverlo, **Más → Exportar respaldo** genera un `.json` que
importás del otro lado.

---

## Las reglas del sistema

| Color | Significado | Cuenta como |
|---|---|---|
| 🟢 Verde | Lo hice | Victoria (VIC) |
| 🟡 Amarillo | No lo hice | Derrota (DER) |
| 🔵 Azul | Libre: fin de semana, feriado o día que no era obligatorio (los pasos lo son siempre) | Neutro |
| ⚪ Gris `?` | Sin dato: día hábil que quedó sin marcar | No hecho en el Prime %, pero no rompe la regla |

1. **Cierre automático del día.** Todo día ya pasado que quedó sin marcar se
   resuelve solo al abrir la app: fin de semana o feriado → azul (no descuenta),
   día hábil → **sin dato**. El hábito de pasos es obligatorio todos los días, así
   que nunca se cierra en azul. El día en curso nunca se auto-cierra. En el respaldo
   el sin dato se guarda como un amarillo anotado en `autoClosed` (lo puso la
   app, no vos); tocar la celda lo convierte en una marca tuya.
2. **Nunca dos amarillos seguidos.** Es la regla dura. Al intentar marcar el 2º
   amarillo consecutivo en un mismo hábito la app pide confirmación explícita y lo
   suma al contador de *reglas rotas* del mes. Los azules no cortan la secuencia:
   se saltean, también de un mes al otro. Un día vacío o sin dato sí la corta.
   En Hoy, la fila del hábito nombra el día en que quedó el amarillo; en fin de
   semana, solo la de los pasos.
3. **Racha.** Verdes consecutivos. El azul no suma pero tampoco corta; el amarillo
   y el sin dato cortan a cero.
4. **Prime %** = verdes ÷ (verdes + amarillos + sin dato) del mes. Los azules
   quedan fuera del denominador porque no eran obligatorios. Los amarillos
   sueltos (*tropiezos*) no rompen la regla, pero sí bajan el Prime %.
5. **Metas.** La progresión automática ignora los días sin dato: no hay un valor
   real que medir.
6. **Feriados.** Los nacionales de Argentina vienen cargados (2026 oficiales; los
   de 2027 calculados por la Ley 27.399, a confirmar con el calendario oficial).
   En Hoy, un botón toma el día como feriado o, si es feriado y te toca trabajar,
   como día hábil.

7. **Cada año arranca de cero.** El 1 de enero empiezan de nuevo las rachas, la
   regla de los dos amarillos y lo pendiente. El año anterior queda cerrado, para
   mirar: no se edita y no cambia si se importan pasos viejos.

## Horarios y recordatorios

Cada hábito puede tener horario (**Más**, tocándolo: desde y hasta). Con horario,
**Hoy** lo ubica en el arco del día y en *Mañana*, *Tarde* o *Noche*, y marca el
bloque de *ahora*.

Una PWA sin servidor no puede programar notificaciones con la app cerrada, así
que los avisos los da la **app de Android** (ver abajo): a la hora de cada
hábito, de lunes a viernes, sin feriados (el de los pasos, todos los días), y no
avisa lo que ya marcaste hoy.
Los hábitos a la misma hora van en un solo aviso. Desde la web, **Más →
Recordatorios en el calendario** sigue bajando un `.ics` para quien prefiera
el calendario.

Lo de la noche se confirma a la mañana: si el último día hábil (hasta 3 días
atrás) quedó con hábitos sin marcar, Hoy lo avisa y *Completar* lleva a ese día.
En la tira de la semana se puede tocar cualquier día del año en curso para
marcarlo o escribir su nota.

## App de Android

Es la misma `index.html` dentro de una app de [Capacitor](https://capacitorjs.com)
(`android/`), con tres agregados que en la web no existen: **avisos programados**
(plugin Local Notifications, alarmas exactas, 14 días hacia adelante que se
reprograman cada vez que marcás algo), **pasos de Health Connect** (plugin
capacitor-health, ver *Pasos*) y **exportar respaldo** con el menú de compartir
(Drive, WhatsApp, mail). Necesita Android 8.0 o más.

Instalarla:

1. En la web: **Más → Exportar respaldo**.
2. **Más → Bajar la app de Android** (la release
   [`android`](https://github.com/sotogaston/mi-prime/releases/tag/android)) y
   abrir el archivo. Android pide permiso para instalar apps de esa fuente: se
   da una vez.
3. En la app: **Más → Importar respaldo**, aceptar las notificaciones y
   **Probar un aviso**. Si un aviso llega tarde: Ajustes → Apps → Mi Prime →
   Batería → Sin restricciones.

Los datos de la app y los de la web son independientes: se pasan con el
respaldo. Las versiones nuevas se instalan encima sin perder nada.

Cómo se arma: el workflow **App de Android** (`.github/workflows/android.yml`)
corre las pruebas en cada push y después compila el APK. El número de versión
es la cantidad de commits, así cada una es mayor que la anterior. Con los
secretos del repo `ANDROID_FIRMA` (la llave `mi-prime.p12` en base64) y
`ANDROID_CLAVE` lo firma; en `main` además lo publica en la release `android`,
que es el link de la web.

La llave **nunca va al repo** (`.gitignore` la bloquea). Está guardada en
Google Drive, en *Mi Prime — llave de la app de Android*: es lo único que hace
falta para volver a cargar los secretos. Si se pierde, la versión siguiente no
se instala encima: hay que exportar, desinstalar, instalar y volver a importar.
En una compu con el SDK de Android también se compila firmado con
`npm run android:apk`, con `android/keystore.properties` apuntando a la llave.

---

## Pasos

La pestaña **Pasos** muestra los pasos por día, semana (lunes a domingo), mes y
año, como Samsung Health: el total, el promedio diario, los días que llegaste a
la meta y el mejor día, con un gráfico de barras (verde = llegó a la meta) y la
tabla de números. La meta es una sola (8.000 si no se cambió; *Cambiar*
debajo del gráfico) y vale **todos los días**, también sábados, domingos y
feriados. Hasta 2026 valía solo en los hábiles, y esos días se siguen viendo
como se midieron (`PASOS_DIARIOS`). *Caminar seguido* es llegar a esa meta: al
llegar se marca solo en verde (como marca de la app; lo que marcaste vos no se
toca) y Hoy muestra los pasos del día contra la meta. Quedarse corto no marca
nada solo: esos días se revisan con *Revisar*.

- **En la app de Android** se leen solos de **Health Connect**, donde Samsung
  Health comparte los pasos (Samsung Health → Ajustes → Health Connect → que
  pueda escribir *Pasos*). La primera vez se toca **Conectar con Health
  Connect** y se da el permiso, que es solo de pasos. Se actualizan al abrir la
  app, al volver a ella, al entrar a Pasos y cada 2 minutos con Pasos en
  pantalla. Health Connect deja traer hasta 30 días anteriores al permiso (pedir
  más atrás es un error), así que la primera lectura es de 29 días; si no
  devuelve la suma por día, la app suma los registros de la app que más pasos
  tiene. Si no hay nada, Pasos dice qué revisar y abre Health Connect.
- **En la web** se carga el CSV de Samsung Health (`…step_daily_trend…csv`,
  de Samsung Health → Ajustes → Descargar datos personales). En la app sirve
  para traer el historial de antes de esos 30 días.

Los pasos se guardan por día en el teléfono y viajan en el respaldo. Health
Connect manda (si Samsung Health recalcula un día, se corrige); el CSV solo
completa o sube. El promedio cuenta los días con dato y deja afuera el día en
curso, que todavía suma. Con los pasos guardados, la app propone marcar
*Caminar seguido* en los días que falten, con la misma hoja de revisión del
import. Qué datos lee y dónde quedan: [`privacidad.html`](privacidad.html).

---

## Comida

La pestaña **Comida** suma las calorías y proteínas del día contra una meta
calculada con tu perfil (sexo, edad, altura, peso, peso meta, ritmo y
actividad, en *Completar perfil*):

- **Gasto diario**: Mifflin-St Jeor (base) × actividad (1,2 a 1,9; *moderada*
  1,55 si no se cambia).
- **Calorías meta**: gasto − déficit del ritmo elegido (0,5 kg por semana =
  550 kcal menos por día, a 7.700 kcal por kilo), nunca debajo de 1.500 kcal
  (hombre) o 1.200 (mujer).
- **Proteína**: 1,8 g por kilo de peso actual.

Con 73,2 kg, 164 cm, 39 años, hombre, moderado y 0,5 kg por semana da unas
**1.880 kcal y 130 g de proteína**, y faltan unas 7 semanas para los 70 kg.
*Registrar* guarda el peso, que recalcula todo, y la cintura (opcional,
una vez por semana alcanza). *Tu cuerpo* muestra cuánto falta para el peso meta y
para la cintura sana, que es menos de la mitad de la altura (con 164 cm, 82 cm).

Lo que comés se carga de tres formas: **Sacar foto**, **Elegir foto** o
**escribirlo** (el lápiz, o el + de la comida que falta). Se pueden mandar **hasta 4 fotos de la misma comida**
(otro plato, otro ángulo, la etiqueta): la primera abre la hoja y desde ahí se
suman las otras, de la cámara o de a varias desde la galería, y van juntas en
un solo pedido. Las fotos (achicadas a 1024 px) van a **Claude Opus 5.5** con
la API de Anthropic, que devuelve cada plato con su porción, calorías y
proteína; antes de guardar se puede corregir cada número, y una aclaración
("era media porción", "sin aceite") cambia la estimación. La foto no se guarda.
Al escribirlo, si no sabés las calorías, las dejás vacías y el botón pasa
a **Calcular**: Claude estima a partir de lo que escribiste ("2 empanadas de
carne"), con la misma hoja para corregir, y se guarda con tu texto como nombre.
Cada cálculo cuesta unos 2 a 3 centavos de dólar (algo menos con texto) en tu
cuenta de Anthropic, o sale de los créditos de API del plan Max: la clave
(*platform.claude.com → Claves de API*) se carga en **Más → Clave de Claude**,
queda solo en el teléfono y **no viaja en el respaldo**.

Cada comida es **desayuno, almuerzo, merienda, cena o colación**: se propone
por la hora (hasta las 11 desayuno, hasta las 16:30 almuerzo, hasta las 20:30
merienda, después cena) y se puede cambiar. Tocando una comida se edita (nombre,
tipo, hora, calorías, proteína) o se borra. Con *Guardar en frecuentes* queda
en **Frecuentes**: las del tipo que toca a esa hora aparecen arriba y se cargan
con un toque. En el gráfico de los últimos 7 días (verde: dentro de la meta;
amarillo: te pasaste) se toca una barra para ver **qué se comió
cada día**, con ‹ › para ir y volver, y para agregar algo a un día pasado.

**Aviso de comidas:** a las 22:00 (se cambia o se apaga en **Más → Avisos**), si falta
alguna de las cuatro, la app de Android avisa cuáles faltan, y Hoy lo muestra
desde esa hora. Se programa para los próximos 14 días
y se reprograma con cada comida que se carga.

El SDK de Anthropic va empaquetado en `vendor/anthropic-sdk.js` (se regenera
con `npm run vendor` a partir de `ia-entrada.mjs`) y se carga recién al
analizar la primera foto.

---

## Lo que gastás de verdad

En **Comida**, la tarjeta *Lo que gastás de verdad* junta el gasto del día y lo
compara con lo que comiste:

- **El gasto:** el reposo (Mifflin-St Jeor), más las **calorías de actividad**
  que el celular pasa a Health Connect (con su permiso; en la web, o si Samsung
  Health no las pasa, se carga a mano el *Total de calorías quemadas* de Samsung
  Health, que manda), más la **digestión** (un 10 % de lo que comiste, que el
  celular no cuenta), más lo que suma la **inclinación de la cinta**.
- **El déficit** del día y el de la semana (de lunes a domingo, en los días con
  los dos datos), y cuánto es en kilos. Para medio kilo por semana hacen falta
  unas 3.850 kcal. Mientras falte comer para llegar a la meta, también dice con
  qué déficit cierra el día si se llega justo a la meta (con la actividad de
  hasta ahora), porque el parcial de la tarde engaña.
- **La actividad del perfil, contra tu gasto real:** con al menos 5 días de datos
  en las últimas 2 semanas, si otra actividad (sedentaria, liviana, moderada o
  intensa) explica mejor lo que gastás, la sugiere y se cambia con un toque, con
  el ritmo que deja las calorías como están: lo que cambia es la estimación de
  cuánto se baja, que pasa a ser real.
- **El fin de semana:** en el perfil se pueden poner calorías propias para el
  sábado y el domingo. De lunes a viernes sigue la meta de siempre; *Tu cuerpo*
  dice el ritmo que da la semana entera (por ejemplo, 1.850 de lunes a viernes y
  2.300 el fin de semana: unos 0,38 kg por semana en vez de 0,5).

En **Pasos**, la **cinta**: cada sesión con los minutos caminando y trotando, su
velocidad y la inclinación. Calcula las calorías con las fórmulas del ACSM
(caminar 0,1·v + 1,8·v·i + 3,5; trotar 0,2·v + 0,9·v·i + 3,5 ml/kg/min) y suma al
gasto solo lo de la inclinación, que el celular no ve porque cuenta pasos.

---

## Las cinco pantallas

- **Hoy** — el arco del día, de las 6 a las 24, con un punto por hábito en su
  horario: se llena cuando lo marcás, y el cielo cambia a la mañana, a la tarde y
  a la noche. Dice cuántos van y cuál sigue. Debajo, la semana (cada día con su
  anillo; tocándolo se ve y se marca ese día), los pasos y las calorías, y los
  hábitos: el círculo lo marca en verde, el nombre abre los estados. Una
  **reflexión** a la mañana y otra desde las 14, de un mazo de 16 mezclado al azar.
  Nota del día.
- **Año** — uno por año. El año **en marcha**: un anillo con una línea por día, tan
  larga como lo hecho; el Prime %, las victorias y la mejor racha; la rueda del
  mes (un anillo por hábito, un sector por día, las celdas se tocan para
  cambiarlas); cada hábito en su tira; y las listas *Hacer más* y *Hacer menos*.
  El año **cerrado**: el Prime mes a mes, el peso y la cintura, los pasos, lo que
  más sostuviste y lo que más te costó.
- **Pasos** — pasos por día, semana, mes y año, con totales y promedios; la cinta.
- **Comida** — cuánto te queda hoy, las cuatro comidas, los últimos 7 días, tu
  cuerpo y lo que gastás de verdad.
- **Más** — los hábitos (alta, edición, horario; los que tienen meta de series o
  minutos pueden pasar a sí o no y volver), el tema claro u oscuro, los avisos y
  el respaldo.

Hasta 2026 la app también llevaba **Gastos** y **Finanzas**. Salieron en 2027, para
ir en una app aparte: lo que se había cargado no se borra, sigue en el teléfono
(`S.finanzas`) y viaja en el respaldo, igual que las marcas de los hábitos de
finanzas, que ya no se muestran ni cuentan.

---

## Estructura

```
mi-prime/
├── index.html              la app entera: HTML + CSS + JS en un archivo
├── manifest.webmanifest    nombre, íconos y modo standalone
├── sw.js                   service worker: caché offline
├── icons/                  192, 512 y maskable
├── android/                la app de Android (Capacitor); android:sync copia la web adentro
├── capacitor.config.json   id de la app y color del ícono de los avisos
├── .github/workflows/      pruebas y APK firmado en cada push
├── privacidad.html         qué datos lee la app (Health Connect la enlaza)
├── test.mjs                379 pruebas automatizadas (Playwright)
├── cargar-logica.mjs       recorta la lógica de index.html para probarla en Node
├── mi-prime-v2.pruebas.js  pruebas de la lógica contra tus datos reales (fuera del repo)
├── ia-entrada.mjs          entrada para empaquetar el SDK de Anthropic (npm run vendor)
├── vendor/                 SDK de Anthropic para las fotos de Comida, y las letras (Gabarito y Onest, SIL OFL)
├── gen-icons.mjs           regenera los íconos (web y Android)
├── PUBLICAR.md             cómo subirla a GitHub Pages
├── package.json
└── README.md
```

Todo el código de la app vive en `index.html`, dividido en 7 secciones
comentadas: estado y persistencia, reglas del sistema, arranque, geometría de las
ruedas, vistas, interacción, y PWA.

La lógica pura (fechas, reglas, estadísticas, metas e import de pasos) está entre
los marcadores `/* @logica:inicio */` y `/* @logica:fin */`. Es la **única copia**:
las pruebas en Node la recortan de ahí con `cargar-logica.mjs`, así que prueban
exactamente lo que se publica. Ese bloque solo puede usar `S` y `save()` de
afuera; `test.mjs` falla si alguien le mete una dependencia del navegador.

## Correr las pruebas

```bash
npm install
npx playwright install chromium
npm test
```

Levantan un servidor estático propio y prueban lo mismo que va a correr en
producción: las reglas de color, la confirmación del 2º amarillo, el cálculo de
rachas, el cierre automático de días pasados, el año cerrado y el que empieza, la
rueda del mes, el alta de hábitos, la persistencia entre recargas, el manifest y los íconos, que el
service worker quede activo, **que la app cargue con la red cortada**, y que
abierta con doble clic desde el disco siga andando.

Las secciones que arman su propio escenario corren de a seis a la vez; lo que dice
cada una sale junto y en orden.

La suite corre con la fecha fija en un miércoles (`HOY_FIJO` en `test.mjs`), así
da lo mismo correrla un domingo. Si ya tenés un Chromium instalado:
`PW_CHROME=/ruta/a/chrome npm test`.

Las pruebas de la lógica contra tus datos reales (respaldo + export de pasos de
Samsung Health, que nunca van al repo) corren con Node, sin navegador:

```bash
PRIME_DATA=/ruta/a/mis-datos node mi-prime-v2.pruebas.js
```

Para verla en local sobre http (con service worker): `npm run serve`.

---

## Decisiones de diseño

- **Sin dependencias.** Ni frameworks ni CDNs: el archivo funciona abierto desde
  el sistema de archivos, en avión, para siempre.
- **Nunca solo el color.** Cada estado va con su glifo (✓ ✕ –), su texto para
  lectores de pantalla y la leyenda. Hay además un modo texturas (rayado
  diagonal) en Más → Aspecto, para daltonismo o impresión.
- **Modo claro y oscuro**, automático según el sistema, o elegido en Más → Aspecto.
- **Degradación**: si el navegador bloquea el almacenamiento local, la app avisa
  ("solo en memoria") en lugar de fallar en silencio.
- **Importar respaldo nunca pisa a ciegas.** El archivo se valida entero antes de
  tocar nada; si está mal, dice por qué y tus datos quedan intactos. Si está
  bien, muestra qué trae y qué reemplaza, y pide confirmación.

- **Sin dependencias también en runtime.** El service worker cachea la app, los
  íconos y las letras, y nada más. No hay CDN que pueda caerse, y la web no tiene build: Capacitor
  solo envuelve la misma `index.html` para Android. La única excepción es el SDK
  de Anthropic para las fotos de Comida, que va copiado en
  `vendor/` (no de un CDN) y se carga solo al analizar una foto.

## Próximos pasos

- Sincronización real entre dispositivos en lugar del export manual.
- Multi-usuario y plantillas de hábitos, para que sirva a otras personas.
- La app de finanzas, aparte, a partir de lo que viaja en el respaldo.
- Play Store vía TWA/Bubblewrap sobre esta misma URL — los requisitos y el costo
  están detallados al final de [`PUBLICAR.md`](PUBLICAR.md).

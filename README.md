# Mi Prime — 31 días para mi prime

PWA de seguimiento de hábitos diarios. Sin backend, sin cuentas, sin base de
datos: la app es un HTML y los datos viven en el propio teléfono. Reemplaza las
planillas de papel **"31 días para mi prime"** y **"Planificación semanal"**.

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
| 🔵 Azul | Libre: fin de semana, feriado o día que no era obligatorio | Neutro |
| ⚪ Gris `?` | Sin dato: día hábil que quedó sin marcar | No hecho en el Prime %, pero no rompe la regla |

1. **Cierre automático del día.** Todo día ya pasado que quedó sin marcar se
   resuelve solo al abrir la app: fin de semana o feriado → azul (no descuenta),
   día hábil → **sin dato**. El día en curso nunca se auto-cierra. En el respaldo
   el sin dato se guarda como un amarillo anotado en `autoClosed` (lo puso la
   app, no vos); tocar la celda lo convierte en una marca tuya.
2. **Nunca dos amarillos seguidos.** Es la regla dura. Al intentar marcar el 2º
   amarillo consecutivo en un mismo hábito la app pide confirmación explícita y lo
   suma al contador de *reglas rotas* del mes. Los azules no cortan la secuencia:
   se saltean, también de un mes al otro. Un día vacío o sin dato sí la corta.
   El cartel "Hoy no podés fallar" nombra el día en que quedó el amarillo y no
   aparece en fin de semana.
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

## Horarios y recordatorios

Cada hábito puede tener horario de lunes a viernes (**Más → ✎**: desde y hasta).
Con horario, **Hoy** se ordena por hora y marca el bloque de *ahora*.

Una PWA sin servidor no puede programar notificaciones con la app cerrada, así
que los avisos los da la **app de Android** (ver abajo): a la hora de cada
hábito, de lunes a viernes, sin feriados, y no avisa lo que ya marcaste hoy.
Los hábitos a la misma hora van en un solo aviso. Desde la web, **Más →
Recordatorios en el calendario** sigue bajando un `.ics` para quien prefiera
el calendario.

Lo de la noche se confirma a la mañana: si el último día hábil (hasta 3 días
atrás) quedó con hábitos sin marcar, Hoy los muestra con ✓ / ✕ antes de que
queden en gris.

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
debajo del gráfico) y vale **de lunes a viernes**: sábados, domingos y feriados
son días libres (barra azul), suman al total y al promedio pero no a *días
hábiles con meta*. *Caminar seguido* es llegar a esa meta: en un día hábil, al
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
*Registrar medidas* guarda el peso, que recalcula todo, y la cintura (opcional,
una vez por semana alcanza): *Tu meta* muestra cuánto cambió desde la primera
medida y la relación cintura/altura, que es sana por debajo de 0,5 (con 164 cm,
menos de 82 cm de cintura). Debajo, la **meta de cintura** con fecha estimada y
la próxima etapa (0,55 y 0,525 de la altura): al principio sale del ritmo de
peso (~0,9 cm por kilo) y, con dos semanas de medidas, de lo que viene bajando,
entre 0,15 y 0,75 cm por semana.

Lo que comés se carga de tres formas: **Sacar foto**, **Elegir foto** o
**Agregar a mano**. Se pueden mandar **hasta 4 fotos de la misma comida**
(otro plato, otro ángulo, la etiqueta): la primera abre la hoja y desde ahí se
suman las otras, de la cámara o de a varias desde la galería, y van juntas en
un solo pedido. Las fotos (achicadas a 1024 px) van a **Claude Opus 5.5** con
la API de Anthropic, que devuelve cada plato con su porción, calorías y
proteína; antes de guardar se puede corregir cada número, y una aclaración
("era media porción", "sin aceite") cambia la estimación. La foto no se guarda.
En *Agregar a mano*, si no sabés las calorías, las dejás vacías y el botón pasa
a **Calcular**: Claude estima a partir de lo que escribiste ("2 empanadas de
carne"), con la misma hoja para corregir, y se guarda con tu texto como nombre.
Cada cálculo cuesta unos 2 a 3 centavos de dólar (algo menos con texto) en tu
cuenta de Anthropic, o sale de los créditos de API del plan Max: la clave
(*platform.claude.com → Claves de API*) se carga en *Calorías con Claude*,
queda solo en el teléfono y **no viaja en el respaldo**. Los últimos 7 días se
ven en una tabla (verde: dentro de la meta o proteína alcanzada; amarillo: te
pasaste de calorías).

Cada comida es **desayuno, almuerzo, merienda, cena o colación**: se propone
por la hora (hasta las 11 desayuno, hasta las 16:30 almuerzo, hasta las 20:30
merienda, después cena) y se puede cambiar. Tocando una comida se edita (nombre,
tipo, hora, calorías, proteína) o se borra. Con *Guardar en frecuentes* queda
en **Frecuentes**: las del tipo que toca a esa hora aparecen arriba y se cargan
con un toque. La tabla de los últimos 7 días se toca para ver **qué se comió
cada día**, con ‹ › para ir y volver, y para agregar algo a un día pasado.

**Aviso de comidas:** a las 22:00 (se cambia o se apaga debajo de la lista de
hoy), si falta alguna de las cuatro, la app de Android avisa cuáles faltan, y
Hoy y Comida lo muestran desde esa hora. Se programa para los próximos 14 días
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
  sábado y el domingo. De lunes a viernes sigue la meta de siempre; *Tu meta*
  dice el ritmo que da la semana entera (por ejemplo, 1.850 de lunes a viernes y
  2.300 el fin de semana: unos 0,38 kg por semana en vez de 0,5).

En **Pasos**, la **cinta**: cada sesión con los minutos caminando y trotando, su
velocidad y la inclinación. Calcula las calorías con las fórmulas del ACSM
(caminar 0,1·v + 1,8·v·i + 3,5; trotar 0,2·v + 0,9·v·i + 3,5 ml/kg/min) y suma al
gasto solo lo de la inclinación, que el celular no ve porque cuenta pasos.

---

## Finanzas

La pestaña **Finanzas** lleva la plata del mes con la misma idea que los
hábitos: cargás lo que pasa y la app hace las cuentas.

- **Podés gastar** (arriba de todo, en cuanto cargás tus cuentas): un solo
  número, cuánto podés gastar por día hasta el día antes del próximo cobro (o
  hasta fin de mes si ya cobraste), para comer y otros gastos. Sale de **tu plata
  hoy**, más lo que **falta cobrar**, menos lo que **falta pagar** y lo
  **guardado** (`guardado`: plata que está en tus cuentas pero ya tiene destino,
  como la renovación del alquiler; se edita en su hoja). Tocando cada renglón:
  actualizar los saldos, ver lo que falta cobrar o pagar con su ✓ (y pasarlo al
  mes que viene) y editar lo guardado. Si no llega al plan de comida, lo avisa.
  Hoy muestra el mismo número. Todo lo demás (la caja día por día, el plan del
  mes, los indicadores, las deudas y el colchón) queda en **Ver más**, que se
  acuerda si lo dejaste abierto.
- **Tu plata hoy** (la caja, en *Ver más*): la plata de verdad, sin
  presupuestos ni supuestos. Cargás lo que tenés en cada cuenta (Mercado Pago,
  Nubi, efectivo…) y abajo están, día por día, lo que falta cobrar y pagar en el
  mes (ingresos en su día de cobro, cuotas y gastos de la casa en su día de pago,
  lo de una sola vez y lo sin fecha al final) con **cuánto te queda después de
  cada cosa**. Avisa el primer día que no alcanza. Arriba, lo **libre hasta fin de
  mes** para comida y gastos (y por semana), o cuánto falta. Con ✓ se marca
  cobrado o pagado: cuánto de verdad, cuándo y de qué cuenta (o que no pasó por
  tus cuentas, como un descuento del sueldo o un saldo a favor), y suma o resta de
  esa cuenta; tocándolo de nuevo se deshace. Los gastos de débito o efectivo
  restan de la cuenta elegida al cargarlos; los de tarjeta, cuando se paga el
  resumen. Un sueldo que se cobra desde el 20 es plata del mes siguiente: lo
  cobrado antes de cargar las cuentas ya está en los saldos (y la caja lo dice:
  *Ya está en estos saldos: Crowdar, cobrado el 30/10*); el del fin de este mes
  aparece aparte recién en los últimos días y, marcado, queda reservado para el
  mes que viene (tocando la reserva se deshace). *Ajustar los saldos* con lo que
  dice el banco deja la diferencia como lo que se fue (o entró) **sin anotar**:
  así la conciliación sale sola. Para mover plata entre tus cuentas o sacar
  efectivo está *Pasar plata de una cuenta a otra*: resta de una y suma a la otra,
  sin contar como gasto ni como sin anotar, y se puede deshacer. Si se borra del
  plan algo que ya se marcó cobrado o pagado, lo marcado sigue en el saldo y se ve
  como *Ya no está en el plan*, para sacarlo si no pasó. *Empezar la caja de
  nuevo* toma los saldos de hoy como punto de partida: lo cobrado y pagado sigue
  marcado, pero como ya incluido en esos saldos, y se borran los ajustes y lo
  marcado del mes que viene. Hoy también muestra tu plata, lo libre y el día que
  no alcanza. Lo marcado pagado con una fecha anterior a la del saldo de esa
  cuenta (un pago del 17 marcado después de cargar el saldo del 21) ya está en el
  saldo y no se resta dos veces.
- **Primero, la comida**: con *Apartar primero la plata para comer* se elige
  cuánto por día (propone el presupuesto de alimentos dividido 30). La caja lo
  separa antes que cualquier pago, del día de hoy hasta el día antes del próximo
  cobro: lo libre es para otros gastos y el aviso dice qué pago no entra *sin
  tocar la plata de comer*.
- **Pasar al mes que viene**: en la hoja de algo pendiente de la caja, *No llego
  este mes: pasarlo a diciembre* deja ese gasto de la casa o esa cuota en $ 0 este
  mes y la suma a la del mes siguiente (la última cuota corre la deuda un mes; en
  una cuota avisa de los punitorios y del Veraz). Lo de una sola vez cambia de
  mes. Un ingreso no se pasa.
- **Lo de una sola vez con día**: un adelanto, un cambio de dólares o un
  descuento del sueldo pueden llevar su día (`fecha`), y caen ese día en la caja.

- **El plan del mes** (con ‹ › para ver otros): lo que entra, la casa, alimentos
  y cuotas, y cuánto **sobra o falta**. Lo que pasa una sola vez (un adelanto
  de sueldo, su descuento, un saldo a favor de la tarjeta) se carga como *algo
  de este mes*. Un sueldo cuenta para el mes que paga: el que se cobra el 30 de
  octubre es plata de noviembre. El aguinaldo es un ingreso que entra solo en
  junio y diciembre.
- **Vencimientos**: cada cuota y cada gasto de la casa del mes, por día, con ✓
  para marcarlo pagado, y cuánto falta pagar. Hoy muestra lo que vence hoy y
  mañana, y lo que venció sin marcar; la app de Android avisa el día antes a
  las 10. Un día 31 en un mes de 30 cae el 30.
- **Alimentos** y **Otros gastos**: el mes cuenta la plata que sale de la
  cuenta (la caja): lo gastado que no fue con tarjeta y lo que queda del
  presupuesto; tocándolos se va a la pestaña **Gastos**, donde se cargan y se
  controlan. Lo pagado con **tarjeta** se paga con el resumen: en un pago, con el
  del mes siguiente; en cuotas, una por mes desde ahí (con el **día de cierre**,
  lo comprado después del cierre va un mes más adelante). Aparece como
  *Tarjeta, de lo cargado en Gastos* en el mes en que se paga, con el detalle, y
  se marca *ya está en el resumen* cuando se carga el resumen real en Deudas, para
  no contarlo dos veces.
- **Indicadores del mes**, con su meta de referencia y si está en meta, en
  palabras: cuotas de deudas y casa como porcentaje del ingreso (hasta 30 % y
  50 %), ahorro (10 % o más), el mes sin lo de una sola vez (sin adelantos,
  préstamos, descuentos ni saldos a favor), la deuda nueva (préstamos con fecha
  de alta, adelantos marcados como deuda, compras en cuotas; meta $ 0) y lo que
  se fue sin anotar, de la conciliación (menos de 10 %).
- **Colchón**: lo ahorrado y los hitos de 1, 3 y 6 meses de gastos (la casa y
  el presupuesto de alimentos y de otros gastos), con el mes en que se llega guardando
  lo que sobra.
- **Deudas**: lo que se debe, la tasa, la cuota y cuándo termina cada una, con
  la más cara arriba; el total y cuánto se va por mes en intereses (más IVA).
  Una deuda puede tener cuotas distintas algunos meses (`plan`): la primera de
  un préstamo, las compras en cuotas de la tarjeta. Cuando se marca pagada la
  última cuota, la deuda **termina**: deja de contar en lo que debés y en la
  lista aparece aparte, como *Terminadas*.
- **Un monto de un solo mes**: al editar un gasto de la casa o una deuda, *Solo
  en noviembre, si es distinto* cambia el monto únicamente del mes que se está
  mirando arriba (lo que falta pasar este mes, una cuota distinta); vacío, sigue
  el de todos los meses, y 0 es que ese mes no se paga.
- **Los próximos 12 meses**: lo que sobra y cómo quedaría el colchón.
- **A dónde vas**: frases con tus números que se actualizan solas: cuánto
  falta o sobra este mes y desde cuándo cierran solos, qué deuda termina y
  cuánto libera, cómo bajan las cuotas, la última cuota, cuándo llegás al
  colchón, cómo vas con alimentos, los días sin deuda nueva y lo que falta
  pagar. En Hoy aparece una tarjeta como la reflexión: una frase de finanzas a
  la mañana y otra a la tarde (un mazo de 12, en rueda) y uno de tus datos, que
  cambia cada día.
- **Hábitos de finanzas**: cuatro hábitos para sumar a Hoy que se marcan solos
  con lo que cargás, como *Caminar seguido* con los pasos. *Anotar lo que
  gasto* queda verde el día que cargás un gasto (si no gastaste, lo marcás vos;
  a las 21 avisa). *Sin deuda nueva* es verde cada día y amarillo el día que
  cargás una deuda tildando *La saqué hoy*, un adelanto marcado como deuda nueva
  o una compra en cuotas (cargar una deuda que ya tenías no cuenta).
  *Alimentos al ritmo* es verde mientras lo gastado en el mes no se adelanta
  más de una semana al presupuesto. *Vencimientos al día* es verde si no hay
  nada vencido sin marcar como pagado (se mira cada día, el de hoy). Lo que
  marcás vos manda y no se toca; lo que marcó la app queda en `marcasFin` y se
  corrige si cambian los datos (un ticket de ayer, un pago marcado tarde). La
  plata no tiene fin de semana: se miran todos los días.

Se carga todo desde la app o de una vez con **Importar finanzas**: un `.json`
con `{ "finanzas": { ... } }`, o un respaldo entero, del que toma solo las
finanzas. Se valida entero antes de tocar nada, reemplaza lo que trae y deja lo
demás (por ejemplo, los gastos ya cargados y sus presupuestos). Con
`{ "actualizar": { "deudas": [ ... ] } }` cambia por `id` lo que ya está y suma
lo nuevo, sin tocar el resto: sirve para cargar un resumen nuevo de la tarjeta
sin pisar lo cargado en el celular. `"presupuestos": { "salidas": 80000 }`
cambia solo esas categorías (con 0, la saca), y `"hechos": { "2026-11": { "m:id": { ... } } }`
corrige lo marcado cobrado o pagado en la caja (con `null`, lo saca). `inicio` es el primer
mes del plan: antes no se cuenta ni se avisa. Los datos viven en el teléfono y
viajan en el respaldo, como el resto; nunca van al repo. Un archivo de finanzas se importa con el botón de Finanzas (a la vista en *Podés gastar*) o con *Importar respaldo* en Más: la app se da cuenta de que es de finanzas y no pisa hábitos ni comidas.

---

## Gastos: la administración de los gastos del mes

El mes de la plata va **de cobro a cobro**: si el sueldo de fin de mes se cobra
el 30 de octubre y es plata de noviembre, lo que se gasta desde ese día también
es de noviembre (del 30/10 al 29/11). Así se cuentan los gastos, el presupuesto,
el ritmo, las estadísticas, el cierre y el plan. Sin sueldos de fin de mes, es
el mes del calendario. Si el cobro se marca en la caja un par de días antes o
después, el mes arranca ese día.

La pestaña **Gastos** es el control de lo que se gasta día a día, con una
mirada de libro contable: un presupuesto por categoría, cada movimiento
anotado, el cierre de fin de mes y las estadísticas, porque lo que no se mide
no se puede mejorar. Arriba, ‹ › para ver otros meses.

- **El mes**: lo gastado contra el presupuesto, cuánto queda, cuánto se puede
  gastar por semana en lo que falta, lo libre de verdad según tu caja y, desde
  el tercer día, a dónde llega a este ritmo. Dividido en **necesario** y
  **gustos**, en pesos y en porcentaje.
- **Cargar un gasto**: **a mano** o con **la foto del ticket o del
  comprobante** (también los de Mercado Pago): Claude Opus 5.5 lee el comercio,
  la fecha, la categoría, **con qué se pagó**, cada renglón (los descuentos en
  negativo) y el total, y antes de guardar se corrige. Se guarda todo menos la
  foto. Un ticket largo va en hasta 4 fotos, a 2048 px para que se lea la letra
  chica, con la misma clave de Anthropic que Comida (unos 2 a 4 centavos de
  dólar por ticket). *Ya está en un gasto de la casa* marca lo que ya se cuenta
  en Casa (una suscripción, los gastos de Tizi): se ve en la lista y en el
  análisis, pero no se suma de nuevo al mes ni al presupuesto.
- **Presupuesto por categoría** (sobres): cada categoría tiene su monto y su
  barra; dice cuánto queda o cuánto y qué porcentaje se pasó. Las categorías
  son de **alimentos** (súper y almacén, verdulería y carnicería, delivery y
  comida hecha, kiosco, café y snacks) y de **otros gastos** (salidas,
  transporte, suscripciones, familia y regalos, gustos personales, casa y
  mantenimiento, salud y farmacia, mascotas, otros), y cada una es una
  **necesidad** o un **gusto**. El primer reparto sale del presupuesto de
  alimentos que había (la mitad al súper, un cuarto a verdulería, un sexto a
  delivery y el resto a kiosco); otros gastos arranca sin presupuesto, para
  medir primero. Los gastos viejos, sin categoría, cuentan como alimentos.
- **Con qué pagaste**: débito, efectivo o transferencia; tarjeta en un pago;
  tarjeta en cuotas, con en cuántas (Claude lo lee si se ve). Decide cuándo sale
  la plata en Finanzas: lo de débito, ese mes; lo de tarjeta, con el resumen.
  Comprar en cuotas es deuda nueva y deja *Sin deuda nueva* en amarillo ese día.
- **Movimientos**: el libro diario del mes, de hoy para atrás, con el total de
  cada día; tocando un gasto se edita (comercio, total, fecha, categoría, medio)
  o se ven los renglones del ticket.
- **Dónde se va la plata**: por semana (de lunes a domingo) o por mes, el total
  dividido en alimentos y otros gastos y el porcentaje de gustos, cada categoría
  de mayor a menor con su porcentaje y lo del período anterior, los **gastos
  hormiga** (los de menos de $ 20.000: cuántos y cuánto suman) y los comercios
  donde más se gastó. Es la base para el análisis de cada sábado.
- **Cierre del mes**: tres pasos para tildar el último día (comparar con los
  resúmenes de la tarjeta y de Mercado Pago y cargar lo que falta, revisar
  dónde te pasaste y por qué, ajustar el presupuesto del mes que viene), con las
  categorías que se pasaron; con los tres, el resumen del mes cerrado. Y la
  **conciliación**: la plata que hay (banco, Mercado Pago y efectivo) al empezar
  y al terminar el mes, y lo que entró en el medio (lo del plan, si no se
  cambia). Lo que salió de verdad menos lo anotado (lo marcado pagado de la casa
  y las cuotas, y los gastos que no fueron con tarjeta) es lo que **se fue sin
  anotar**, en pesos y en porcentaje.
- **Cómo vamos**: la curva de lo gastado en el mes contra el presupuesto
  repartido parejo (tocando un día se ve el detalle), necesidad o gusto y con
  qué pagaste en barras con su porcentaje, los últimos 6 meses contra el
  presupuesto, y las estadísticas: por día, por gasto, cuántos gastos, el día
  y el día de la semana de más gasto, hormiga, gustos, con tarjeta y contra el
  mes anterior.

---

## Las ocho pantallas

- **Hoy** — checklist en orden de horario, con un toque = verde. El `⋯` abre el
  selector de los tres colores. Banner de alerta cuando un hábito viene de
  amarillo y hoy no puede fallar (nunca en fin de semana ni feriado). Lo que
  quedó sin marcar el último día hábil, para confirmarlo. **Reflexión**: una
  frase a la mañana y otra distinta desde las 14, de un mazo de 16 sobre la
  disciplina mezclado al azar, sin repetir hasta pasar por todas (la maldición
  de la disciplina, quedarse quieto duele más que avanzar, "la calidad no es un
  acto, es un hábito"…); tocándola se ven todas y cuántas veces marcaste verde
  desde que empezaste. **Tu plata hoy**: lo que tenés, lo libre hasta fin de
  mes y el día que no alcanza. Nota del día.
- **Mes** — la rueda de 31 días: un anillo por hábito del centro hacia afuera, un
  sector por día, el día de hoy con contorno, Prime % en el centro. Las celdas se
  tocan para cambiarlas.
- **Semanas** — la planilla semanal: un hábito por vez en bloques 1-7 / 8-14 /
  15-21 / 22-28 / últimos días, cada uno con su VIC y DER, más el total del mes.
- **Pasos** — pasos por día, semana, mes y año, con totales y promedios.
- **Comida** — calorías y proteínas del día contra la meta, por foto o escribiendo lo que comiste;
  lo que gastás de verdad y el déficit del día y de la semana.
- **Gastos** — la administración de los gastos: presupuesto por categoría,
  necesidad o gusto, con qué pagaste, los movimientos, dónde se va la plata, el
  cierre del mes y cómo vamos en gráficos y estadísticas.
- **Finanzas** — tu plata hoy y lo que falta cobrar y pagar día por día; el plan
  del mes con lo que sobra o falta, indicadores, a dónde vas, colchón y deudas.
- **Más** — hábitos (alta, edición, orden; los que tienen meta de series o minutos
  pueden pasar a sí o no y volver), listas *Hacer menos* y *Hacer más*,
  tabla historial del mes, ajustes y respaldo.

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
├── test.mjs                621 pruebas automatizadas (Playwright)
├── cargar-logica.mjs       recorta la lógica de index.html para probarla en Node
├── mi-prime-v2.pruebas.js  pruebas de la lógica contra tus datos reales (fuera del repo)
├── ia-entrada.mjs          entrada para empaquetar el SDK de Anthropic (npm run vendor)
├── vendor/                 SDK de Anthropic empaquetado, para las fotos de Comida y los tickets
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
rachas, el cierre automático de días pasados, la geometría de las dos ruedas, el
alta de hábitos, la persistencia entre recargas, el manifest y los íconos, que el
service worker quede activo, **que la app cargue con la red cortada**, y que
abierta con doble clic desde el disco siga andando.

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
- **Paleta validada para daltonismo.** Verde `#0ca30c`, amarillo `#fab219`, azul
  `#2a78d6` (claro) / `#3987e5` (oscuro). Separación CVD ΔE 11.3 en el peor par.
  El amarillo queda por debajo de 3:1 de contraste en modo claro, así que **nunca
  va solo**: siempre lo acompañan glifo (✓ ✕ – ?), etiqueta de texto, leyenda y la
  tabla historial. Hay además un modo texturas (rayado diagonal) en Ajustes para
  daltonismo severo o impresión.
- **Modo claro y oscuro**, automático según el sistema, con toggle manual.
- **Degradación**: si el navegador bloquea el almacenamiento local, la app avisa
  ("solo en memoria") en lugar de fallar en silencio.
- **Importar respaldo nunca pisa a ciegas.** El archivo se valida entero antes de
  tocar nada; si está mal, dice por qué y tus datos quedan intactos. Si está
  bien, muestra qué trae y qué reemplaza, y pide confirmación.

- **Sin dependencias también en runtime.** El service worker cachea seis archivos
  y nada más. No hay CDN que pueda caerse, y la web no tiene build: Capacitor
  solo envuelve la misma `index.html` para Android. La única excepción es el SDK
  de Anthropic para las fotos de Comida y de los tickets, que va copiado en
  `vendor/` (no de un CDN) y se carga solo al analizar una foto.

## Próximos pasos

- Sincronización real entre dispositivos en lugar del export manual.
- Multi-usuario y plantillas de hábitos, para que sirva a otras personas.
- Vista anual y comparación mes contra mes.
- Play Store vía TWA/Bubblewrap sobre esta misma URL — los requisitos y el costo
  están detallados al final de [`PUBLICAR.md`](PUBLICAR.md).

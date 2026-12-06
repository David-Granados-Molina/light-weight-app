# Registrar entreno, versión 2

Lo que pide el diagrama y las dos maquetas que venían dentro del SVG. Esto es
la referencia: si algo de aquí no se cumple, es que falta por hacer.

## El camino

```
Registrar entreno hoy
├─ Cargar una rutina guardada → elegir rutina → Comenzar rutina → ENTRENO GUIADO
└─ Entreno libre → [Añadir ejercicio] [Añadir nota de la sesión]
                     └─ Añadir ejercicio → BUSCADOR A PANTALLA COMPLETA
```

Las dos ramas acaban en la misma pantalla de entreno guiado. La diferencia es
con qué empieza: la rutina trae sus ejercicios y su plan de series; el entreno
libre empieza vacío y se van añadiendo.

## Pantalla de entreno guiado

Arriba, fija:

- `‹ Tirón` — el nombre de la rutina. La flecha **devuelve a inicio**.
- `11:40 · 4/12 series` — cronómetro de la duración del entreno y cuántas
  series llevas de las planeadas.
- `Terminar` — cierra el entreno. **Pide confirmación antes.**
- Fila de chips con los ejercicios de la rutina. Al tocar uno, salta a él.

El ejercicio, uno por pantalla:

- Nombre en español y, debajo o entre paréntesis, el inglés.
- Vídeo, gif o foto de cómo se hace.
- Miniatura de los músculos trabajados. **Al tocarla se abre una tarjeta**
  («Qué trabaja esta sesión») con la silueta de frente y de espalda y los
  músculos de toda la sesión resaltados.
- Músculo trabajado y material usado (mancuerna, peso corporal…).
- `Plan: 3 × 12` — lo que manda la rutina.
- `Última vez (martes, 7 de agosto): +7 × 10, +7 × 9, +7 × 8`.
- `Mejor: 7 kg` — el peso máximo levantado en ese ejercicio.

Las series, en filas:

- Un círculo con el número de serie que **se va rellenando de color** conforme
  se completan.
- Dos columnas con `−` y `+`: `Extra (kg)` y `Reps`. (El par de columnas
  depende del modo del ejercicio: peso/reps, solo reps, tiempo…)
- Un **check** a la derecha: marca la serie como hecha y **arranca el descanso**.
- **Deslizar a la izquierda: borrar la serie.**
- **Deslizar a la derecha: copiar la serie**, que se pega sola en la siguiente.
- `+ Añadir serie`.

Abajo:

- `‹ Anterior` y `Siguiente ›` para moverse por los ejercicios.
- Debajo de esos dos, **a todo el ancho**: `Añadir ejercicio` y
  `Añadir nota de la sesión`.
- Barra de descanso pegada al fondo cuando corre: `2:27 · Descanso`, `−15s`,
  `+15s`, pausa y `Saltar`.

## Buscador a pantalla completa

- Título `Añadir ejercicio` y un botón `Por músculo`.
- Buscador: `Buscar entre 1.424 ejercicios…`, que busca mientras escribes y
  **por el nombre en español y en inglés**.
- Tres filas de chips:
  - `Favoritos (n)` · `Elegidos (n)` · `Todo` · y luego por músculo.
  - `Cualquier tipo` · `Fuerza` · `Calistenia` · `Halterofilia`…
  - `Cualquier equipo` · `Peso corporal` · `Mancuerna`…
- Primera tarjeta siempre: **`Crea tu propio ejercicio`** — «nombre + parte del
  cuerpo, y una foto o vídeo si quieres».
- Rejilla de tarjetas con la imagen, el nombre, el músculo y el material, y un
  `+` en la esquina para añadirlo.

## Estado

Hecho y probado en local: las dos entradas (rutina y entreno libre), la
pantalla guiada entera (cronómetro, contador de series, chips para saltar de
ejercicio, plan, última vez, mejor marca, series con `−`/`+`, el check que
arranca el descanso, deslizar para borrar o copiar, anterior y siguiente, las
dos acciones a todo el ancho), la barra de descanso, la tarjeta de músculos,
el calentamiento de la rutina y el buscador a pantalla completa con favoritos.
El entreno se guarda con su hora de inicio y su duración.

## Lo que hay que resolver

- ~~1.424 ejercicios no caben en una respuesta.~~ Resuelto: la búsqueda y los
  filtros van en el servidor (`GET /api/exercises` con `q`, `category`,
  `bodyPart`, `equipment`, `type`, `soloFavoritos`, `limit`, `offset`, y
  `GET /api/exercises/filtros` para los valores de los chips).
- ~~Favoritos por usuario.~~ Resuelto: tabla `ExerciseFavorite` y tres
  endpoints.
- ~~La duración del entreno no se guardaba.~~ Resuelto: `startedAt` y
  `durationSec` en `WorkoutSession`.
- ~~La silueta con los músculos.~~ Resuelta: dibujada a mano para el proyecto,
  sin licencia de terceros que cumplir.

- ~~La galería y el formulario de rutinas se bajaban el catálogo entero.~~
  Resuelto: las dos pantallas usan ya la búsqueda paginada del servidor.
- ~~Buscar por texto se saltaba el filtro de usuario.~~ Resuelto: el `OR` del
  texto pisaba al `OR` de la visibilidad por ser la misma clave del `where`, así
  que teclear en el buscador enseñaba los ejercicios privados de los demás.
  Ahora los dos van dentro de un `AND`. Comprobado con dos usuarios reales.
- ~~Un entreno abierto más de un día no se podía guardar nunca.~~ Resuelto: una
  duración absurda se recorta, no tira el entreno.
- ~~Reintentar Terminar apuntaba el entreno dos veces.~~ Resuelto: el borrador
  lleva un `clientId` y el servidor reconoce el reenvío.
- ~~Borrar y copiar una serie solo existían como gesto.~~ Resuelto: el número de
  la serie abre un menú con las dos acciones.

Queda pendiente:

- **Los kilos con decimales se escriben con punto** en el historial
  (`202.5kg` en vez de `202,5 kg`): `formatSet()` de `core/utils/format.ts` no
  usa `formatNumber()`. Es anterior a la versión 2.
- **No hay ni un test de las pantallas nuevas.** Los dos fallos graves de
  arriba se habrían cazado con dos tests cortos: que buscar con texto no cruce
  usuarios, y que el borrador no pierda nada al persistirse.
- **La barra de pestañas de la app se sale a lo ancho con el texto al 200 %**
  (384 px en una pantalla de 375). Es del armazón, no del entreno.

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

## Lo que hay que resolver

- **1.424 ejercicios no caben en una respuesta** (el catálogo entero son 1,4 MB).
  La búsqueda y los filtros van en el servidor: ya están en
  `GET /api/exercises` (`q`, `category`, `bodyPart`, `equipment`, `type`,
  `limit`, `offset`) y `GET /api/exercises/filtros`.
- **Favoritos** necesitan guardarse por usuario: tabla y endpoints nuevos.
- **La duración del entreno** no se guarda hoy: `WorkoutSession` no tiene ni
  comienzo ni duración.
- **La silueta con los músculos** necesita un dibujo propio: el de la maqueta es
  de otra aplicación y no se puede usar.

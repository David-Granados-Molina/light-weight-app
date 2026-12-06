import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/async-handler';
import { prisma } from '../lib/prisma';
import { ejercicioVisible, puedeGestionar, visiblePara } from '../lib/exercise-scope';
import { aRegiones, comunes, terminosDe } from '../lib/musculos';

export const exercisesRouter = Router();

// Una URL de fuera o la ruta de la copia local, que empieza por barra.
const imagenUrl = z
  .string()
  .max(500)
  .refine((valor) => /^https?:\/\//.test(valor) || valor.startsWith('/'), 'Tiene que ser una URL o una ruta local');

const exerciseSchema = z.object({
  name: z.string().min(2),
  category: z.enum(['gym', 'calistenia']),
  type: z.enum(['empuje', 'tiron', 'pierna', 'core', 'cardio']),
  inputType: z.enum(['peso', 'reps', 'tiempo', 'emom', 'min']),
  muscleGroup: z.string().optional().nullable(),
  primaryMuscles: z.array(z.string().min(1).max(40)).max(8).optional(),
  secondaryMuscles: z.array(z.string().min(1).max(40)).max(8).optional(),
  imageUrl: imagenUrl.optional().nullable().or(z.literal('')),
  imageAuthor: z.string().max(120).optional().nullable(),
  imageLicense: z.string().max(60).optional().nullable(),
});

const vacioANull = <T>(valor: T | '' | undefined): T | null | undefined =>
  valor === '' ? null : valor;

/**
 * El catálogo ya no cabe en una sola respuesta: con el importado son más de mil
 * ejercicios, así que el buscador pide por páginas y filtra en el servidor.
 * Sin `limit` se devuelve todo, como antes, para lo que todavía lo espera.
 */
/**
 * Cuantos ejercicios como mucho en una respuesta paginada. El movil enseña 40
 * por pagina; el tope esta para que una llamada a mano no se baje el catalogo
 * entero por la puerta de atras, que es justo lo que se queria arreglar.
 */
const TOPE = 500;

/**
 * Los parametros vienen de la barra de direcciones, asi que se validan como el
 * cuerpo de un POST. Sin esto un `?category=foo` llega hasta Prisma y sale como
 * un 500, y un `?limit=-5` acaba en un `take` negativo, que en Prisma significa
 * "hacia atras" y devuelve otra pagina distinta de la pedida.
 */
const busquedaSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(['gym', 'calistenia']).optional(),
  type: z.enum(['empuje', 'tiron', 'pierna', 'core', 'cardio']).optional(),
  bodyPart: z.string().max(60).optional(),
  equipment: z.string().max(60).optional(),
  soloFavoritos: z.enum(['true', 'false']).optional(),
  soloMios: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(0).max(TOPE).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// GET /api/exercises?q=&category=&bodyPart=&equipment=&type=&soloFavoritos=&soloMios=&limit=&offset=
exercisesRouter.get('/', asyncHandler(async (req, res) => {
  const parsed = busquedaSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { category, bodyPart, equipment, type, soloMios, soloFavoritos } = parsed.data;
  const userId = req.userId!;
  const limit = parsed.data.limit ?? 0;
  const offset = parsed.data.offset ?? 0;
  const texto = parsed.data.q ?? '';
  const where = {
    // Dentro de un AND para que el OR de la visibilidad y el del texto no se pisen:
    // como claves del mismo objeto, el segundo anularía al primero y una búsqueda
    // dejaría ver los ejercicios privados de otros usuarios.
    AND: [
      visiblePara(userId),
      ...(texto
        ? [
            {
              // Se busca por los dos nombres: quien escribe "bench press" y quien
              // escribe "press de banca" buscan lo mismo.
              OR: [
                { name: { contains: texto, mode: 'insensitive' as const } },
                { nameEn: { contains: texto, mode: 'insensitive' as const } },
              ],
            },
          ]
        : []),
    ],
    ...(soloMios === 'true' ? { createdById: userId } : {}),
    ...(soloFavoritos === 'true' ? { favorites: { some: { userId } } } : {}),
    ...(category ? { category } : {}),
    ...(type ? { type } : {}),
    ...(bodyPart ? { bodyPart } : {}),
    ...(equipment ? { equipment } : {}),
  };

  const exercises = await prisma.exercise.findMany({
    where,
    orderBy: { name: 'asc' },
    ...(limit ? { take: limit, skip: offset } : {}),
    // Solo las filas de este usuario: sin el filtro vendrían los favoritos de todos.
    include: { favorites: { where: { userId }, select: { userId: true } } },
  });

  const conFavorito = exercises.map(({ favorites, ...ejercicio }) => ({
    ...ejercicio,
    favorito: favorites.length > 0,
  }));

  if (!limit) return res.json(conFavorito);

  const total = await prisma.exercise.count({ where });
  res.json({ items: conFavorito, total, offset, limit });
}));

// Antes de /:id, que si no se tragaría "favoritos" como un identificador.
exercisesRouter.get('/favoritos', asyncHandler(async (req, res) => {
  const favoritos = await prisma.exerciseFavorite.findMany({
    where: { userId: req.userId! },
    select: { exerciseId: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(favoritos.map((f) => f.exerciseId));
}));

// Marcar y desmarcar son idempotentes: el cliente reintenta sin miedo a un 409.
exercisesRouter.put('/:id/favorito', asyncHandler(async (req, res) => {
  const exercise = await ejercicioVisible(req.userId!, req.params.id);
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado' });

  const clave = { userId: req.userId!, exerciseId: exercise.id };
  await prisma.exerciseFavorite.upsert({ where: { userId_exerciseId: clave }, create: clave, update: {} });
  res.json({ exerciseId: exercise.id, favorito: true });
}));

exercisesRouter.delete('/:id/favorito', asyncHandler(async (req, res) => {
  const exercise = await ejercicioVisible(req.userId!, req.params.id);
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado' });

  await prisma.exerciseFavorite.deleteMany({ where: { userId: req.userId!, exerciseId: exercise.id } });
  res.json({ exerciseId: exercise.id, favorito: false });
}));

// GET /api/exercises/filtros -> los valores que de verdad hay, para los chips
exercisesRouter.get('/filtros', asyncHandler(async (req, res) => {
  const visibles = { where: visiblePara(req.userId!) };

  const [partes, equipos] = await Promise.all([
    prisma.exercise.groupBy({ by: ['bodyPart'], _count: true, ...visibles }),
    prisma.exercise.groupBy({ by: ['equipment'], _count: true, ...visibles }),
  ]);

  const limpia = (filas: { _count: number }[], clave: 'bodyPart' | 'equipment') =>
    filas
      .map((f) => ({ valor: (f as never as Record<string, string | null>)[clave], total: f._count }))
      .filter((f): f is { valor: string; total: number } => !!f.valor)
      .sort((a, b) => b.total - a.total);

  res.json({ bodyParts: limpia(partes, 'bodyPart'), equipment: limpia(equipos, 'equipment') });
}));

/**
 * GET /api/exercises/:id/parecidos -> otros ejercicios que trabajan lo mismo
 *
 * Para cuando la máquina está ocupada y hay que cambiar de ejercicio sin
 * cambiar de entreno. Se resuelve en el servidor y no en el navegador porque
 * son mil cuatrocientos ejercicios: traerlos todos para cruzar dos listas de
 * músculos costaría más que la consulta entera.
 *
 * Qué cuenta como "lo mismo" no se puede comparar letra a letra, porque los
 * datos vienen de dos sitios: los del catálogo traen `target` y `bodyPart` en
 * inglés, y los que se crea uno en la galería traen los músculos escritos a
 * mano y en español. Los dos se llevan al vocabulario de `lib/musculos` y se
 * ordena por cuánto coincide.
 */
exercisesRouter.get('/:id/parecidos', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const origen = await ejercicioVisible(userId, req.params.id);
  if (!origen) return res.status(404).json({ error: 'Ejercicio no encontrado' });

  const principales = aRegiones([origen.target, ...origen.primaryMuscles]);
  const secundarias = aRegiones(origen.secondaryMuscles);
  const terminos = terminosDe(new Set([...principales, ...secundarias]));

  const candidatos = await prisma.exercise.findMany({
    where: {
      AND: [
        visiblePara(userId),
        { id: { not: origen.id } },
        {
          OR: [
            ...(terminos.length
              ? [
                  { target: { in: terminos, mode: 'insensitive' as const } },
                  { primaryMuscles: { hasSome: terminos } },
                  { secondaryMuscles: { hasSome: terminos } },
                ]
              : []),
            ...(origen.bodyPart ? [{ bodyPart: origen.bodyPart }] : []),
            ...(origen.muscleGroup ? [{ muscleGroup: origen.muscleGroup }] : []),
          ],
        },
      ],
    },
    orderBy: { name: 'asc' },
    take: 400,
    include: { favorites: { where: { userId }, select: { userId: true } } },
  });

  // Primero lo que trabaja de lleno lo mismo, luego lo que lo roza como
  // secundario, y al final lo que solo comparte la parte del cuerpo: es la
  // pista más floja de las tres y está ahí para que la lista no salga vacía.
  const puntos = (e: (typeof candidatos)[number]) => {
    const suyas = aRegiones([e.target, ...e.primaryMuscles]);
    const suyasFlojas = aRegiones(e.secondaryMuscles);
    return (
      comunes(principales, suyas) * 10 +
      comunes(principales, suyasFlojas) * 4 +
      comunes(secundarias, suyas) * 4 +
      comunes(secundarias, suyasFlojas) +
      (origen.bodyPart && e.bodyPart === origen.bodyPart ? 3 : 0) +
      (origen.equipment && e.equipment === origen.equipment ? 1 : 0)
    );
  };

  const ordenados = candidatos
    .map((e) => ({ e, puntos: puntos(e) }))
    .filter((c) => c.puntos > 0 || candidatos.length <= 20)
    .sort((a, b) => b.puntos - a.puntos || a.e.name.localeCompare(b.e.name, 'es'))
    .slice(0, 40)
    .map(({ e: { favorites, ...ejercicio } }) => ({ ...ejercicio, favorito: favorites.length > 0 }));

  res.json(ordenados);
}));

exercisesRouter.get('/:id', asyncHandler(async (req, res) => {
  const exercise = await ejercicioVisible(req.userId!, req.params.id);
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado' });
  res.json(exercise);
}));

exercisesRouter.post('/', asyncHandler(async (req, res) => {
  const parsed = exerciseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // El nombre solo choca con los que ya ve este usuario: los suyos y los del
  // catálogo base.
  const repetido = await prisma.exercise.findFirst({
    where: { name: parsed.data.name, ...visiblePara(req.userId!) },
    select: { id: true },
  });
  if (repetido) return res.status(409).json({ error: 'Ya existe un ejercicio con ese nombre' });

  try {
    const exercise = await prisma.exercise.create({
      data: { ...parsed.data, imageUrl: vacioANull(parsed.data.imageUrl) ?? null, createdById: req.userId! },
    });
    res.status(201).json(exercise);
  } catch {
    res.status(409).json({ error: 'Ya existe un ejercicio con ese nombre' });
  }
}));

exercisesRouter.put('/:id', asyncHandler(async (req, res) => {
  const parsed = exerciseSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const actual = await ejercicioVisible(req.userId!, req.params.id);
  if (!actual) return res.status(404).json({ error: 'Ejercicio no encontrado' });
  if (!(await puedeGestionar(req.userId!, actual))) return res.status(403).json({ error: 'No autorizado' });

  if (parsed.data.name && parsed.data.name !== actual.name) {
    const repetido = await prisma.exercise.findFirst({
      where: { name: parsed.data.name, id: { not: actual.id }, ...visiblePara(req.userId!) },
      select: { id: true },
    });
    if (repetido) return res.status(409).json({ error: 'Ya existe un ejercicio con ese nombre' });
  }

  const { imageUrl, imageAuthor, imageLicense, ...resto } = parsed.data;

  try {
    const exercise = await prisma.exercise.update({
      where: { id: actual.id },
      data: {
        ...resto,
        ...(imageUrl !== undefined ? { imageUrl: vacioANull(imageUrl) } : {}),
        ...(imageAuthor !== undefined ? { imageAuthor } : {}),
        ...(imageLicense !== undefined ? { imageLicense } : {}),
      },
    });
    res.json(exercise);
  } catch {
    res.status(404).json({ error: 'Ejercicio no encontrado' });
  }
}));

exercisesRouter.delete('/:id', asyncHandler(async (req, res) => {
  const exercise = await ejercicioVisible(req.userId!, req.params.id);
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado' });
  if (!(await puedeGestionar(req.userId!, exercise))) return res.status(403).json({ error: 'No autorizado' });

  // Borrarlo dejaría entrenos y rutinas apuntando al vacío, así que se dice
  // cuántos lo usan en vez de fallar con un error de clave ajena.
  const [enEntrenos, enRutinas] = await Promise.all([
    prisma.sessionExercise.count({ where: { exerciseId: exercise.id } }),
    prisma.routineExercise.count({ where: { exerciseId: exercise.id } }),
  ]);
  if (enEntrenos || enRutinas) {
    return res.status(409).json({ error: 'El ejercicio está en uso', enEntrenos, enRutinas });
  }

  await prisma.exercise.delete({ where: { id: exercise.id } });
  res.status(204).send();
}));

import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/async-handler';
import { prisma } from '../lib/prisma';
import { ejercicioVisible, puedeGestionar, visiblePara } from '../lib/exercise-scope';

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
const TOPE = 500;

// GET /api/exercises?q=&category=&bodyPart=&equipment=&type=&soloFavoritos=&limit=&offset=
exercisesRouter.get('/', asyncHandler(async (req, res) => {
  const { category, q, bodyPart, equipment, type } = req.query;
  const userId = req.userId!;
  const limit = Math.min(Number(req.query.limit) || 0, TOPE);
  const offset = Number(req.query.offset) || 0;

  const texto = String(q ?? '').trim();
  const where = {
    ...visiblePara(userId),
    ...(req.query.soloFavoritos === 'true' ? { favorites: { some: { userId } } } : {}),
    ...(category ? { category: category as 'gym' | 'calistenia' } : {}),
    ...(type ? { type: type as 'empuje' | 'tiron' | 'pierna' | 'core' | 'cardio' } : {}),
    ...(bodyPart ? { bodyPart: String(bodyPart) } : {}),
    ...(equipment ? { equipment: String(equipment) } : {}),
    // Se busca por los dos nombres: quien escribe "bench press" y quien escribe
    // "press de banca" buscan lo mismo.
    ...(texto
      ? {
          OR: [
            { name: { contains: texto, mode: 'insensitive' as const } },
            { nameEn: { contains: texto, mode: 'insensitive' as const } },
          ],
        }
      : {}),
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

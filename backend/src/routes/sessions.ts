import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/async-handler';
import { addDays, startOfDay } from '../lib/dateUtils';
import { prisma } from '../lib/prisma';
import { ejerciciosVisibles } from '../lib/exercise-scope';

export const sessionsRouter = Router();

const setSchema = z.object({
  setNumber: z.number().int().min(1),
  weight: z.number().min(0).optional().nullable(),
  reps: z.number().int().min(0).optional().nullable(),
  time: z.number().int().min(0).optional().nullable(),
});

const sessionExerciseSchema = z.object({
  exerciseId: z.string(),
  note: z.string().max(500).optional().nullable(),
  inputTypeOverride: z.enum(['peso', 'reps', 'tiempo', 'emom', 'min']).optional().nullable(),
  sets: z.array(setSchema).min(1),
});

const sessionSchema = z.object({
  date: z.coerce.date().optional(),
  category: z.enum(['gym', 'calistenia']),
  type: z.enum(['empuje', 'tiron', 'pierna', 'core', 'cardio']),
  notes: z.string().optional().nullable(),
  routineId: z.string().optional().nullable(),
  startedAt: z.coerce.date().optional().nullable(),
  durationSec: z.number().int().min(0).max(86400).optional().nullable(),
  exercises: z.array(sessionExerciseSchema).min(1),
});

export const sessionInclude = {
  exercises: {
    orderBy: { order: 'asc' as const },
    include: { exercise: true, sets: { orderBy: { setNumber: 'asc' as const } } },
  },
};

const include = sessionInclude;

// GET /api/sessions?category=gym|calistenia&q=texto&exerciseId=...&from=YYYY-MM-DD&to=YYYY-MM-DD&limit=20&offset=0
sessionsRouter.get('/', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const { category, q, exerciseId, from, to, limit, offset } = req.query;

  const sessions = await prisma.workoutSession.findMany({
    where: {
      userId,
      ...(category ? { category: category as 'gym' | 'calistenia' } : {}),
      ...(q
        ? {
            exercises: {
              some: { exercise: { name: { contains: String(q) } } },
            },
          }
        : {}),
      ...(exerciseId ? { exercises: { some: { exerciseId: String(exerciseId) } } } : {}),
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: new Date(String(from)) } : {}),
              ...(to ? { lte: new Date(String(to)) } : {}),
            },
          }
        : {}),
    },
    orderBy: { date: 'desc' },
    take: limit ? Number(limit) : undefined,
    skip: offset ? Number(offset) : undefined,
    include,
  });

  res.json(sessions);
}));

// GET /api/sessions/last?exerciseIds=id1,id2,... -> última sesión registrada para cada ejercicio
sessionsRouter.get('/last', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const ids = String(req.query.exerciseIds ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  const result: Record<string, { date: string; sets: unknown[]; inputTypeOverride: string | null } | null> = {};
  for (const id of ids) result[id] = null;
  if (!ids.length) return res.json(result);

  const sessionExercises = await prisma.sessionExercise.findMany({
    where: { exerciseId: { in: ids }, session: { userId } },
    include: { session: true, sets: { orderBy: { setNumber: 'asc' } } },
    orderBy: { session: { date: 'desc' } },
  });

  for (const se of sessionExercises) {
    if (result[se.exerciseId] === null) {
      result[se.exerciseId] = { date: se.session.date.toISOString(), sets: se.sets, inputTypeOverride: se.inputTypeOverride };
    }
  }

  res.json(result);
}));

// GET /api/sessions/records?exerciseIds=id1,id2,... -> el tope de cada ejercicio
//
// Es lo que la pantalla de entreno enseña como "Mejor: 7 kg". Se calcula en el
// servidor porque, si no, el móvil tendría que bajarse el histórico entero de
// cada ejercicio solo para quedarse con un número.
sessionsRouter.get('/records', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const ids = String(req.query.exerciseIds ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  const records: Record<string, { peso: number | null; reps: number | null; tiempo: number | null }> = {};
  for (const id of ids) records[id] = { peso: null, reps: null, tiempo: null };
  if (!ids.length) return res.json(records);

  const topes = await prisma.sessionSet.groupBy({
    by: ['sessionExerciseId'],
    where: { sessionExercise: { exerciseId: { in: ids }, session: { userId } } },
    _max: { weight: true, reps: true, time: true },
  });

  // El agrupado va por serie, no por ejercicio: hay que volver a juntar cada
  // tope con el ejercicio al que pertenece.
  const deQuienEs = await prisma.sessionExercise.findMany({
    where: { id: { in: topes.map((t) => t.sessionExerciseId) } },
    select: { id: true, exerciseId: true },
  });
  const ejercicioDe = new Map(deQuienEs.map((se) => [se.id, se.exerciseId]));

  const mayor = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));

  for (const tope of topes) {
    const exerciseId = ejercicioDe.get(tope.sessionExerciseId);
    if (!exerciseId || !records[exerciseId]) continue;

    const previo = records[exerciseId];
    records[exerciseId] = {
      peso: mayor(previo.peso, tope._max.weight),
      reps: mayor(previo.reps, tope._max.reps),
      tiempo: mayor(previo.tiempo, tope._max.time),
    };
  }

  res.json(records);
}));

// GET /api/sessions/by-date/:date -> entreno existente ese día (para editarlo), o 404 si no hay
sessionsRouter.get('/by-date/:date', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const day = new Date(req.params.date);
  if (Number.isNaN(day.getTime())) return res.status(400).json({ error: 'Fecha no válida' });

  const start = startOfDay(day);
  const session = await prisma.workoutSession.findFirst({
    where: { userId, date: { gte: start, lt: addDays(start, 1) } },
    include,
  });

  if (!session) return res.status(404).json({ error: 'No hay entreno ese día' });
  res.json(session);
}));

sessionsRouter.get('/:id', asyncHandler(async (req, res) => {
  const session = await prisma.workoutSession.findFirst({
    where: { id: req.params.id, userId: req.userId! },
    include,
  });
  if (!session) return res.status(404).json({ error: 'Entreno no encontrado' });
  res.json(session);
}));

sessionsRouter.post('/', asyncHandler(async (req, res) => {
  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userId = req.userId!;
  const { exercises, date, ...rest } = parsed.data;

  if (!(await ejerciciosVisibles(userId, exercises.map((e) => e.exerciseId)))) {
    return res.status(400).json({ error: 'Hay ejercicios que no están en tu galería' });
  }

  const session = await prisma.workoutSession.create({
    data: {
      ...rest,
      userId,
      date: date ?? new Date(),
      exercises: {
        create: exercises.map((e, i) => ({
          exerciseId: e.exerciseId,
          // La nota se escribe durante el entreno y es lo único que no se puede
          // reconstruir después: si no se guarda aquí, se pierde al terminar.
          note: e.note ?? null,
          order: i,
          inputTypeOverride: e.inputTypeOverride ?? null,
          sets: {
            create: e.sets.map((s) => ({
              setNumber: s.setNumber,
              weight: s.weight ?? null,
              reps: s.reps ?? null,
              time: s.time ?? null,
            })),
          },
        })),
      },
    },
    include,
  });

  res.status(201).json(session);
}));

sessionsRouter.put('/:id', asyncHandler(async (req, res) => {
  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { exercises, date, ...rest } = parsed.data;

  if (!(await ejerciciosVisibles(req.userId!, exercises.map((e) => e.exerciseId)))) {
    return res.status(400).json({ error: 'Hay ejercicios que no están en tu galería' });
  }

  const owned = await prisma.workoutSession.findFirst({
    where: { id: req.params.id, userId: req.userId! },
    select: { id: true },
  });
  if (!owned) return res.status(404).json({ error: 'Entreno no encontrado' });

  try {
    const session = await prisma.$transaction(async (tx) => {
      await tx.sessionExercise.deleteMany({ where: { sessionId: req.params.id } });

      return tx.workoutSession.update({
        where: { id: req.params.id },
        data: {
          ...rest,
          date: date ?? new Date(),
          exercises: {
            create: exercises.map((e, i) => ({
              exerciseId: e.exerciseId,
              note: e.note ?? null,
              order: i,
              inputTypeOverride: e.inputTypeOverride ?? null,
              sets: {
                create: e.sets.map((s) => ({
                  setNumber: s.setNumber,
                  weight: s.weight ?? null,
                  reps: s.reps ?? null,
                  time: s.time ?? null,
                })),
              },
            })),
          },
        },
        include,
      });
    });

    res.json(session);
  } catch {
    res.status(404).json({ error: 'Entreno no encontrado' });
  }
}));

sessionsRouter.delete('/:id', asyncHandler(async (req, res) => {
  const { count } = await prisma.workoutSession.deleteMany({
    where: { id: req.params.id, userId: req.userId! },
  });
  if (!count) return res.status(404).json({ error: 'Entreno no encontrado' });

  res.status(204).send();
}));

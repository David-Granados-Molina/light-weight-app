import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/async-handler';
import { addDays, startOfDay } from '../lib/dateUtils';
import { prisma } from '../lib/prisma';
import { ejerciciosVisibles } from '../lib/exercise-scope';

export const sessionsRouter = Router();

/** Un dia entero: lo que dura el entreno mas largo que tiene sentido apuntar. */
const TOPE_DURACION = 86400;

/**
 * Cuantos ejercicios se consultan de golpe en "ultima vez" y "mejor marca". La
 * pantalla nunca pide mas de los que tiene el entreno; el tope esta para que
 * una llamada a mano no lance un IN de miles de elementos contra la base.
 */
const TOPE_IDS = 60;

/** Los ejercicios que pide el cliente, sin repetidos y acotados. */
function idsPedidos(valor: unknown): string[] {
  const ids = String(valor ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  return [...new Set(ids)].slice(0, TOPE_IDS);
}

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
  // Los que comparten número y van seguidos se hicieron en superserie.
  supersetGroup: z.number().int().min(0).max(50).optional().nullable(),
  sets: z.array(setSchema).min(1),
});

const sessionSchema = z.object({
  date: z.coerce.date().optional(),
  category: z.enum(['gym', 'calistenia']),
  type: z.enum(['empuje', 'tiron', 'pierna', 'core', 'cardio']),
  notes: z.string().optional().nullable(),
  routineId: z.string().optional().nullable(),
  startedAt: z.coerce.date().optional().nullable(),
  /**
   * Un entreno que se queda abierto de un viernes a un lunes trae una duracion
   * absurda, pero el entreno es bueno: se recorta en vez de rechazarlo, porque
   * devolver 400 aqui significa perder para siempre lo que el usuario acaba de
   * hacer y no hay forma de recuperarlo desde la pantalla.
   */
  durationSec: z
    .number()
    .int()
    .transform((segundos) => Math.min(Math.max(segundos, 0), TOPE_DURACION))
    .optional()
    .nullable(),
  clientId: z.string().uuid().optional().nullable(),
  exercises: z.array(sessionExerciseSchema).min(1),
});

export const sessionInclude = {
  exercises: {
    orderBy: { order: 'asc' as const },
    include: { exercise: true, sets: { orderBy: { setNumber: 'asc' as const } } },
  },
};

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
    include: sessionInclude,
  });

  res.json(sessions);
}));

// GET /api/sessions/last?exerciseIds=id1,id2,... -> última sesión registrada para cada ejercicio
sessionsRouter.get('/last', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const ids = idsPedidos(req.query.exerciseIds);

  type Ultima = { date: string; sets: unknown[]; inputTypeOverride: string | null } | null;
  // Sin prototipo: las claves vienen del cliente y "__proto__" no debe acabar
  // siendo una asignacion al prototipo del objeto.
  const result: Record<string, Ultima> = Object.create(null);
  for (const id of ids) result[id] = null;
  if (!ids.length) return res.json(result);

  // Una consulta de una fila por ejercicio, no el historico completo de todos:
  // de este endpoint solo se enseña la ultima vez, y traer dos años de press de
  // banca con sus series para quedarse con la primera fila era el grueso del
  // tiempo de esta pantalla.
  const ultimas = await Promise.all(
    ids.map((id) =>
      prisma.sessionExercise.findFirst({
        where: { exerciseId: id, session: { userId } },
        include: { session: { select: { date: true } }, sets: { orderBy: { setNumber: 'asc' } } },
        orderBy: { session: { date: 'desc' } },
      }),
    ),
  );

  ids.forEach((id, i) => {
    const se = ultimas[i];
    if (se) result[id] = { date: se.session.date.toISOString(), sets: se.sets, inputTypeOverride: se.inputTypeOverride };
  });

  res.json(result);
}));

// GET /api/sessions/records?exerciseIds=id1,id2,... -> el tope de cada ejercicio
//
// Es lo que la pantalla de entreno enseña como "Mejor: 7 kg". Se calcula en el
// servidor porque, si no, el móvil tendría que bajarse el histórico entero de
// cada ejercicio solo para quedarse con un número.
sessionsRouter.get('/records', asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const ids = idsPedidos(req.query.exerciseIds);

  type Record_ = { peso: number | null; reps: number | null; tiempo: number | null };
  const records: Record<string, Record_> = Object.create(null);
  for (const id of ids) records[id] = { peso: null, reps: null, tiempo: null };
  if (!ids.length) return res.json(records);

  // Agrupado por ejercicio directamente en SQL. Con `groupBy` de Prisma solo se
  // puede agrupar por serie, que da una fila por ejercicio *y por sesion*: eso
  // crece con el historico y obliga a una segunda consulta para traducir los
  // identificadores y a reagrupar en Node lo que la base ya sabe hacer.
  const filas = await prisma.$queryRaw<{ exerciseId: string; peso: number | null; reps: number | null; tiempo: number | null }[]>`
    SELECT se."exerciseId" AS "exerciseId",
           MAX(ss."weight") AS "peso",
           MAX(ss."reps") AS "reps",
           MAX(ss."time") AS "tiempo"
      FROM "SessionSet" ss
      JOIN "SessionExercise" se ON se."id" = ss."sessionExerciseId"
      JOIN "WorkoutSession" w ON w."id" = se."sessionId"
     WHERE se."exerciseId" IN (${Prisma.join(ids)})
       AND w."userId" = ${userId}
     GROUP BY se."exerciseId"
  `;

  for (const fila of filas) {
    if (!records[fila.exerciseId]) continue;
    records[fila.exerciseId] = { peso: fila.peso, reps: fila.reps, tiempo: fila.tiempo };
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
    include: sessionInclude,
  });

  if (!session) return res.status(404).json({ error: 'No hay entreno ese día' });
  res.json(session);
}));

sessionsRouter.get('/:id', asyncHandler(async (req, res) => {
  const session = await prisma.workoutSession.findFirst({
    where: { id: req.params.id, userId: req.userId! },
    include: sessionInclude,
  });
  if (!session) return res.status(404).json({ error: 'Entreno no encontrado' });
  res.json(session);
}));

sessionsRouter.post('/', asyncHandler(async (req, res) => {
  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userId = req.userId!;
  const { exercises, date, clientId, ...rest } = parsed.data;

  // El mismo borrador reenviado: el POST anterior si llego, pero su respuesta no.
  // Devolver lo que ya hay evita apuntar el entreno dos veces, que ademas queda
  // invisible porque la pantalla de editar solo encuentra el primero del dia.
  if (clientId) {
    const yaGuardado = await prisma.workoutSession.findFirst({ where: { userId, clientId }, include: sessionInclude });
    if (yaGuardado) return res.status(200).json(yaGuardado);
  }

  if (!(await ejerciciosVisibles(userId, exercises.map((e) => e.exerciseId)))) {
    return res.status(400).json({ error: 'Hay ejercicios que no están en tu galería' });
  }

  const crear = () => prisma.workoutSession.create({
    data: {
      ...rest,
      userId,
      clientId: clientId ?? null,
      date: date ?? new Date(),
      exercises: {
        create: exercises.map((e, i) => ({
          exerciseId: e.exerciseId,
          // La nota se escribe durante el entreno y es lo único que no se puede
          // reconstruir después: si no se guarda aquí, se pierde al terminar.
          note: e.note ?? null,
          order: i,
          inputTypeOverride: e.inputTypeOverride ?? null,
          supersetGroup: e.supersetGroup ?? null,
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
    include: sessionInclude,
  });

  try {
    res.status(201).json(await crear());
  } catch (error) {
    // Dos reintentos a la vez: el segundo choca con el indice unico. Es el mismo
    // entreno, asi que vale el que gano la carrera.
    const choque = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
    if (!choque || !clientId) throw error;
    res.status(200).json(await prisma.workoutSession.findFirst({ where: { userId, clientId }, include: sessionInclude }));
  }
}));

sessionsRouter.put('/:id', asyncHandler(async (req, res) => {
  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { exercises, date, clientId: _sinUsar, ...rest } = parsed.data;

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
              supersetGroup: e.supersetGroup ?? null,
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
        include: sessionInclude,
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

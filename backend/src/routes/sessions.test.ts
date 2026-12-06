import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { Actor, crearActor, crearEjercicio, limpiar } from '../test/datos';

interface EntrenoInput {
  category: string;
  type: string;
  date?: string;
  notes?: string;
  clientId?: string;
  durationSec?: number;
  exercises: { exerciseId: string; note?: string; sets: { setNumber: number; weight?: number; reps?: number }[] }[];
}

/** Un entreno mínimo que el endpoint acepta. */
function entreno(exerciseId: string, extra: Partial<EntrenoInput> = {}): EntrenoInput {
  return {
    category: 'gym',
    type: 'empuje',
    exercises: [{ exerciseId, sets: [{ setNumber: 1, weight: 20, reps: 10 }] }],
    ...extra,
  };
}

describe('POST /api/sessions', () => {
  let mia: Actor;
  let ajena: Actor;
  let ejercicio: { id: string };
  let ajeno: { id: string };

  beforeAll(async () => {
    await limpiar();
    mia = await crearActor('ses-mia');
    ajena = await crearActor('ses-ajena');
    ejercicio = await crearEjercicio('banca', null);
    ajeno = await crearEjercicio('banca ajena', ajena.id);
  });

  afterAll(limpiar);

  /**
   * Lo que pasa con mala cobertura en el gimnasio: el POST llega pero su
   * respuesta se pierde, y el usuario vuelve a darle a Terminar. Sin esto
   * quedaban dos entrenos el mismo día, y la pantalla de editar solo encuentra
   * el primero, así que el duplicado falseaba el histórico sin que se viera.
   */
  it('reenviar el mismo entreno devuelve el que ya se guardó, no uno nuevo', async () => {
    const clientId = randomUUID();
    const cuerpo = entreno(ejercicio.id, { clientId });

    const primero = await request(app).post('/api/sessions').set(mia.cabecera).send(cuerpo);
    const reintento = await request(app).post('/api/sessions').set(mia.cabecera).send(cuerpo);

    expect(primero.status).toBe(201);
    expect(reintento.status).toBe(200);
    expect(reintento.body.id).toBe(primero.body.id);

    const cuantos = await prisma.workoutSession.count({ where: { userId: mia.id, clientId } });
    expect(cuantos).toBe(1);
  });

  it('dos entrenos distintos con clientId distinto sí son dos', async () => {
    const a = await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ejercicio.id, { clientId: randomUUID() }));
    const b = await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ejercicio.id, { clientId: randomUUID() }));

    expect(a.body.id).not.toBe(b.body.id);
  });

  it('sin clientId se guarda igual, que es como entra el entreno escrito a mano', async () => {
    const res = await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ejercicio.id));

    expect(res.status).toBe(201);
    expect(res.body.clientId).toBeNull();
  });

  it('el clientId de una no choca con el mismo clientId de otra', async () => {
    const clientId = randomUUID();
    const suyo = await crearEjercicio('banca de la otra', ajena.id);

    await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ejercicio.id, { clientId })).expect(201);
    await request(app).post('/api/sessions').set(ajena.cabecera).send(entreno(suyo.id, { clientId })).expect(201);
  });

  /**
   * Un entreno que se queda abierto de un viernes a un lunes trae una duración
   * absurda. Antes zod la rechazaba y el entreno se perdía para siempre: el
   * usuario le daba a Terminar en bucle sobre algo que no iba a colar nunca.
   */
  it('una duración imposible se recorta en vez de tirar el entreno', async () => {
    const res = await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ejercicio.id, { durationSec: 999_999 }));

    expect(res.status).toBe(201);
    expect(res.body.durationSec).toBe(86_400);
  });

  it('una duración negativa se queda en cero', async () => {
    const res = await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ejercicio.id, { durationSec: -30 }));

    expect(res.status).toBe(201);
    expect(res.body.durationSec).toBe(0);
  });

  it('no se puede guardar un entreno con un ejercicio que no es tuyo', async () => {
    const res = await request(app).post('/api/sessions').set(mia.cabecera).send(entreno(ajeno.id));

    expect(res.status).toBe(400);
  });

  it('un entreno sin ejercicios no se guarda', async () => {
    const res = await request(app).post('/api/sessions').set(mia.cabecera).send({ category: 'gym', type: 'empuje', exercises: [] });

    expect(res.status).toBe(400);
  });

  it('la nota del ejercicio se guarda, que es lo único que no se puede reconstruir', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .set(mia.cabecera)
      .send({
        category: 'gym',
        type: 'empuje',
        notes: 'me dolía el hombro',
        exercises: [{ exerciseId: ejercicio.id, note: 'bajé el peso', sets: [{ setNumber: 1, reps: 8 }] }],
      });

    expect(res.body.notes).toBe('me dolía el hombro');
    expect(res.body.exercises[0].note).toBe('bajé el peso');
  });
});

describe('GET /api/sessions/last y /records', () => {
  let mia: Actor;
  let ajena: Actor;
  let ejercicio: { id: string };

  beforeAll(async () => {
    await limpiar();
    mia = await crearActor('hist-mia');
    ajena = await crearActor('hist-ajena');
    ejercicio = await crearEjercicio('dominadas', null);

    // Tres entrenos del mismo ejercicio, de más viejo a más nuevo.
    const dias = [
      { fecha: '2026-01-01', peso: 10, reps: 5 },
      { fecha: '2026-02-01', peso: 30, reps: 3 },
      { fecha: '2026-03-01', peso: 20, reps: 12 },
    ];
    for (const dia of dias) {
      await request(app)
        .post('/api/sessions')
        .set(mia.cabecera)
        .send({
          date: dia.fecha,
          category: 'gym',
          type: 'tiron',
          exercises: [{ exerciseId: ejercicio.id, sets: [{ setNumber: 1, weight: dia.peso, reps: dia.reps }] }],
        });
    }
  });

  afterAll(limpiar);

  it('"última vez" trae el entreno más reciente, no el primero que salga', async () => {
    const res = await request(app).get('/api/sessions/last').query({ exerciseIds: ejercicio.id }).set(mia.cabecera);

    expect(res.body[ejercicio.id].date).toContain('2026-03-01');
    expect(res.body[ejercicio.id].sets[0].weight).toBe(20);
  });

  /** El tope es de todo el histórico, no solo del último entreno. */
  it('"mejor marca" es el máximo de todas las veces, cada campo por su lado', async () => {
    const res = await request(app).get('/api/sessions/records').query({ exerciseIds: ejercicio.id }).set(mia.cabecera);

    expect(res.body[ejercicio.id]).toEqual({ peso: 30, reps: 12, tiempo: null });
  });

  it('el histórico de una no se ve desde la cuenta de la otra', async () => {
    const ultima = await request(app).get('/api/sessions/last').query({ exerciseIds: ejercicio.id }).set(ajena.cabecera);
    const topes = await request(app).get('/api/sessions/records').query({ exerciseIds: ejercicio.id }).set(ajena.cabecera);

    expect(ultima.body[ejercicio.id]).toBeNull();
    expect(topes.body[ejercicio.id]).toEqual({ peso: null, reps: null, tiempo: null });
  });

  it('un ejercicio sin histórico sale en la respuesta, vacío', async () => {
    const otro = await crearEjercicio('sin historico', null);
    const res = await request(app)
      .get('/api/sessions/records')
      .query({ exerciseIds: `${ejercicio.id},${otro.id}` })
      .set(mia.cabecera);

    expect(res.body[otro.id]).toEqual({ peso: null, reps: null, tiempo: null });
  });

  it('sin ejercicios que pedir no revienta', async () => {
    await request(app).get('/api/sessions/last').set(mia.cabecera).expect(200);
    await request(app).get('/api/sessions/records').set(mia.cabecera).expect(200);
  });

  /** Las claves vienen del cliente: `__proto__` no debe tocar ningún prototipo. */
  it('un identificador con nombre de trampa no ensucia el objeto', async () => {
    const res = await request(app).get('/api/sessions/records').query({ exerciseIds: '__proto__' }).set(mia.cabecera);

    expect(res.status).toBe(200);
    expect(({} as Record<string, unknown>).peso).toBeUndefined();
  });

  it('pedir muchos ejercicios de golpe no lanza un IN gigante contra la base', async () => {
    // 150 y no miles: por encima de eso la petición ni llega, porque la línea
    // de consulta pasa del tamaño máximo que acepta Node.
    const muchos = Array.from({ length: 150 }, () => randomUUID()).join(',');
    const res = await request(app).get('/api/sessions/records').query({ exerciseIds: muchos }).set(mia.cabecera);

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).length).toBeLessThanOrEqual(60);
  });
});

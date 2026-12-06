import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { Actor, crearActor, crearEjercicio, limpiar, MARCA } from '../test/datos';

describe('GET /api/exercises', () => {
  let mia: Actor;
  let ajena: Actor;

  beforeAll(async () => {
    await limpiar();
    mia = await crearActor('mia');
    ajena = await crearActor('ajena');

    await crearEjercicio('press del catalogo', null);
    await crearEjercicio('press mio', mia.id);
    await crearEjercicio('press ajeno', ajena.id);
  });

  afterAll(limpiar);

  // Solo los de la prueba: la base de desarrollo tiene 1.424 ejercicios más.
  const nombres = (res: { body: { items: { name: string }[] } }) =>
    res.body.items.filter((e) => e.name.startsWith(MARCA)).map((e) => e.name);

  /**
   * La prueba que justifica todas las demás.
   *
   * El filtro de visibilidad y el del texto escribían los dos una clave `OR` en
   * el mismo objeto, así que escribir algo en el buscador borraba el filtro por
   * usuario y salían los ejercicios privados de los demás.
   */
  it('buscar por texto no enseña los ejercicios privados de otra persona', async () => {
    const res = await request(app).get('/api/exercises').query({ q: `${MARCA} press`, limit: 100 }).set(mia.cabecera);

    expect(res.status).toBe(200);
    expect(nombres(res)).toEqual(
      expect.arrayContaining([`${MARCA} press del catalogo`, `${MARCA} press mio`]),
    );
    expect(nombres(res)).not.toContain(`${MARCA} press ajeno`);
  });

  it('tampoco los enseña buscando por el nombre en inglés', async () => {
    const res = await request(app).get('/api/exercises').query({ q: `${MARCA} press ajeno english`, limit: 100 }).set(mia.cabecera);

    expect(res.status).toBe(200);
    expect(nombres(res)).toHaveLength(0);
  });

  it('sin texto tampoco, que es como ya funcionaba', async () => {
    // Sin `limit` vienen todos los visibles, que es la única forma de afirmar
    // que uno concreto no está sin que el orden alfabético decida por nosotros.
    const res = await request(app).get('/api/exercises').set(mia.cabecera);

    const todos = (res.body as { name: string }[]).map((e) => e.name);
    expect(todos).toContain(`${MARCA} press mio`);
    expect(todos).not.toContain(`${MARCA} press ajeno`);
  });

  it('el texto busca a la vez por el nombre en español y en inglés', async () => {
    const porEspanol = await request(app).get('/api/exercises').query({ q: `${MARCA} press mio`, limit: 50 }).set(mia.cabecera);
    const porIngles = await request(app).get('/api/exercises').query({ q: `${MARCA} press mio english`, limit: 50 }).set(mia.cabecera);

    expect(nombres(porEspanol)).toContain(`${MARCA} press mio`);
    expect(nombres(porIngles)).toContain(`${MARCA} press mio`);
  });

  it('soloMios deja fuera los del catálogo común', async () => {
    const res = await request(app).get('/api/exercises').query({ q: `${MARCA} press`, soloMios: 'true', limit: 50 }).set(mia.cabecera);

    expect(nombres(res)).toEqual([`${MARCA} press mio`]);
  });

  it('sin limit devuelve una lista pelada, como esperan las pantallas antiguas', async () => {
    const res = await request(app).get('/api/exercises').query({ q: `${MARCA} press mio` }).set(mia.cabecera);

    expect(Array.isArray(res.body)).toBe(true);
  });

  it('con limit devuelve la página y el total de los que hay', async () => {
    const res = await request(app).get('/api/exercises').query({ q: `${MARCA} press`, limit: 1 }).set(mia.cabecera);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.limit).toBe(1);
    expect(res.body.total).toBeGreaterThanOrEqual(2);
  });

  it('offset no repite lo que ya vino en la página anterior', async () => {
    const primera = await request(app).get('/api/exercises').query({ q: `${MARCA} press`, limit: 1 }).set(mia.cabecera);
    const segunda = await request(app).get('/api/exercises').query({ q: `${MARCA} press`, limit: 1, offset: 1 }).set(mia.cabecera);

    expect(segunda.body.items[0].id).not.toBe(primera.body.items[0].id);
  });

  /**
   * Un parámetro raro tiene que salir como 400. Antes llegaba hasta Prisma y
   * salía como 500, que es la API diciendo que la rota es ella.
   */
  it.each([
    ['category que no existe', { category: 'foo' }],
    ['type que no existe', { type: 'foo' }],
    ['limit negativo', { limit: -5 }],
    ['offset negativo', { offset: -1 }],
    ['limit por encima del tope', { limit: 5000 }],
  ])('rechaza con 400 un %s', async (_caso, query) => {
    const res = await request(app).get('/api/exercises').query(query).set(mia.cabecera);

    expect(res.status).toBe(400);
  });

  it('sin token no se ve nada', async () => {
    const res = await request(app).get('/api/exercises').query({ q: `${MARCA} press` });

    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toContain('invalid_token');
  });
});

describe('favoritos', () => {
  let mia: Actor;
  let ajena: Actor;
  let ejercicio: { id: string };
  let ajeno: { id: string };

  beforeAll(async () => {
    await limpiar();
    mia = await crearActor('fav-mia');
    ajena = await crearActor('fav-ajena');
    ejercicio = await crearEjercicio('sentadilla', null);
    ajeno = await crearEjercicio('sentadilla ajena', ajena.id);
  });

  afterAll(limpiar);

  it('marcar dos veces el mismo favorito no se queja', async () => {
    await request(app).put(`/api/exercises/${ejercicio.id}/favorito`).set(mia.cabecera).expect(200);
    await request(app).put(`/api/exercises/${ejercicio.id}/favorito`).set(mia.cabecera).expect(200);

    const res = await request(app).get('/api/exercises').query({ soloFavoritos: 'true', limit: 50 }).set(mia.cabecera);
    expect(res.body.items.map((e: { id: string }) => e.id)).toContain(ejercicio.id);
  });

  it('el favorito de una no se ve desde la cuenta de la otra', async () => {
    const res = await request(app).get('/api/exercises').query({ soloFavoritos: 'true', limit: 50 }).set(ajena.cabecera);

    expect(res.body.items.map((e: { id: string }) => e.id)).not.toContain(ejercicio.id);
  });

  it('no se puede marcar como favorito un ejercicio que no se ve', async () => {
    await request(app).put(`/api/exercises/${ajeno.id}/favorito`).set(mia.cabecera).expect(404);
  });

  it('quitar un favorito que no estaba puesto no es un error', async () => {
    await request(app).delete(`/api/exercises/${ejercicio.id}/favorito`).set(mia.cabecera).expect(200);
    await request(app).delete(`/api/exercises/${ejercicio.id}/favorito`).set(mia.cabecera).expect(200);
  });

  it('/favoritos y /filtros no se confunden con un identificador', async () => {
    await request(app).get('/api/exercises/favoritos').set(mia.cabecera).expect(200);
    await request(app).get('/api/exercises/filtros').set(mia.cabecera).expect(200);
  });

  afterAll(async () => {
    await prisma.exerciseFavorite.deleteMany({ where: { exerciseId: ejercicio.id } });
  });
});

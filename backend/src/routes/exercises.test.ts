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

describe('GET /api/exercises/:id/parecidos', () => {
  let mia: Actor;
  let ajena: Actor;
  let origen: { id: string };

  // La base de desarrollo tiene 1.424 ejercicios de verdad: con músculos reales
  // los de la prueba se quedarían fuera del corte de la respuesta.
  const MUSCULO = 'musculo-de-prueba';
  const OTRO_MUSCULO = 'otro-musculo-de-prueba';
  const ZONA = 'zona-de-prueba';

  beforeAll(async () => {
    await limpiar();
    mia = await crearActor('mia');
    ajena = await crearActor('ajena');

    origen = await crearEjercicio('press banca', null, {
      target: MUSCULO,
      bodyPart: ZONA,
      equipment: 'barra-de-prueba',
    });
    await crearEjercicio('aperturas', null, { target: MUSCULO, bodyPart: ZONA });
    await crearEjercicio('fondos', null, { target: OTRO_MUSCULO, bodyPart: ZONA });
    await crearEjercicio('curl', null, { target: OTRO_MUSCULO, bodyPart: 'otra-zona-de-prueba' });
    // Uno hecho a mano: sin `target`, con los músculos escritos en el array.
    await crearEjercicio('press mio', mia.id, { primaryMuscles: [MUSCULO] });
    await crearEjercicio('press ajeno', ajena.id, { primaryMuscles: [MUSCULO] });
  });

  afterAll(limpiar);

  const nombres = (res: { body: { name: string }[] }) =>
    res.body.filter((e) => e.name.startsWith(MARCA)).map((e) => e.name.replace(`${MARCA} `, ''));

  it('propone los que comparten músculo', async () => {
    const res = await request(app).get(`/api/exercises/${origen.id}/parecidos`).set(mia.cabecera);

    expect(res.status).toBe(200);
    expect(nombres(res)).toContain('aperturas');
  });

  /* El catálogo guarda `target` y las fichas propias un array: valen las dos. */
  it('propone también los creados a mano, que no tienen target', async () => {
    const res = await request(app).get(`/api/exercises/${origen.id}/parecidos`).set(mia.cabecera);

    expect(nombres(res)).toContain('press mio');
  });

  it('no se propone a sí mismo', async () => {
    const res = await request(app).get(`/api/exercises/${origen.id}/parecidos`).set(mia.cabecera);

    expect(nombres(res)).not.toContain('press banca');
  });

  /*
   * El fallo que esto caza: un `OR` de músculos escrito como hermano del `OR`
   * de visibilidad lo anularía, y cambiar de ejercicio pasaría a ofrecer los
   * ejercicios privados de otra persona.
   */
  it('no propone los ejercicios privados de otro', async () => {
    const res = await request(app).get(`/api/exercises/${origen.id}/parecidos`).set(mia.cabecera);

    expect(nombres(res)).not.toContain('press ajeno');
  });

  it('pone primero el que comparte músculo y después el que solo comparte zona', async () => {
    const res = await request(app).get(`/api/exercises/${origen.id}/parecidos`).set(mia.cabecera);
    const lista = nombres(res);

    expect(lista.indexOf('aperturas')).toBeLessThan(lista.indexOf('fondos'));
  });

  it('deja fuera lo que no comparte ni músculo ni zona', async () => {
    const res = await request(app).get(`/api/exercises/${origen.id}/parecidos`).set(mia.cabecera);

    expect(nombres(res)).not.toContain('curl');
  });

  it('un ejercicio que no existe para ti es un 404', async () => {
    const privado = await crearEjercicio('privado de mia', mia.id, { target: MUSCULO });
    const res = await request(app).get(`/api/exercises/${privado.id}/parecidos`).set(ajena.cabecera);

    expect(res.status).toBe(404);
  });
});

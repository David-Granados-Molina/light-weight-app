import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashTokenRestablecer } from '../lib/auth';
import { prisma } from '../lib/prisma';
import { MARCA, limpiar } from '../test/datos';

/**
 * El correo se intercepta en vez de enviarse.
 *
 * No es por evitar el envío —sin API key tampoco saldría— sino porque el token
 * del enlace no se puede sacar de la base: allí solo está su SHA-256. La única
 * forma de probar el flujo completo de recuperación es leer el enlace por donde
 * sale, que es justo aquí.
 */
const { enviados } = vi.hoisted(() => ({
  enviados: [] as { email: string; enlace: string }[],
}));

vi.mock('../lib/mailer', () => ({
  sendPasswordResetEmail: async (email: string, enlace: string) => {
    enviados.push({ email, enlace });
    return 'user' as const;
  },
  describeMailConfig: () => '[mailer] interceptado por las pruebas',
}));

// Se importa después del mock: `app` arrastra el mailer por la cadena de rutas.
const { app } = await import('../app');

/** El token que viaja en el enlace, que es lo que luego hay que enviar. */
function tokenDelUltimoEnlace(): string {
  const enlace = enviados.at(-1)?.enlace;
  if (!enlace) throw new Error('No se ha enviado ningún enlace');
  return new URL(enlace).searchParams.get('token') ?? '';
}

let contador = 0;

/** Una cuenta recién dada de alta: existe, pero todavía sin contraseña. */
async function crearCuenta(apodo: string): Promise<{ id: string; email: string }> {
  const email = `${MARCA}-${apodo}-${Date.now()}-${contador++}@example.invalid`;
  const user = await prisma.user.create({ data: { name: `${MARCA} ${apodo}`, email } });
  return { id: user.id, email };
}

const BUENA = 'contrasena-larga-1';
const OTRA = 'otra-contrasena-2';

describe('entrar con contraseña', () => {
  beforeAll(limpiar);
  afterAll(limpiar);
  beforeEach(() => {
    enviados.length = 0;
  });

  it('un email que no está dado de alta no entra, y se le dice', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nadie@example.invalid', password: BUENA });

    expect(res.status).toBe(404);
  });

  /**
   * El caso de las tres cuentas que vienen del acceso por código: existen y no
   * tienen contraseña. La pantalla se apoya en este 409 para ofrecer crearla, así
   * que el `sinContrasena` es parte del contrato, no un detalle del mensaje.
   */
  it('una cuenta sin contraseña pide crearla en vez de rechazar el intento', async () => {
    const cuenta = await crearCuenta('sin-clave');

    const res = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: BUENA });

    expect(res.status).toBe(409);
    expect(res.body.sinContrasena).toBe(true);
  });

  it('crear la primera contraseña deja entrar con ella y abre la sesión al momento', async () => {
    const cuenta = await crearCuenta('primera');

    const creada = await request(app)
      .post('/api/auth/crear-contrasena')
      .send({ email: cuenta.email, password: BUENA });

    expect(creada.status).toBe(200);
    expect(creada.body.token).toBeTruthy();

    // El token que devuelve vale de verdad: no hay que volver a entrar.
    const yo = await request(app).get('/api/auth/me').set({ Authorization: `Bearer ${creada.body.token}` });
    expect(yo.status).toBe(200);
    expect(yo.body.email).toBe(cuenta.email);

    const entrada = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: BUENA });
    expect(entrada.status).toBe(200);
    expect(entrada.body.token).toBeTruthy();
  });

  it('el email se reconoce con mayúsculas y espacios de sobra', async () => {
    const cuenta = await crearCuenta('normaliza');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: `  ${cuenta.email.toUpperCase()} `, password: BUENA });

    expect(res.status).toBe(200);
  });

  it('la contraseña equivocada no entra', async () => {
    const cuenta = await crearCuenta('mala-clave');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });

    const res = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: OTRA });

    expect(res.status).toBe(401);
    expect(res.body.token).toBeUndefined();
  });

  /** Si esto cayera, cualquiera podría robar una cuenta ya reclamada. */
  it('no se puede crear una contraseña encima de otra que ya existe', async () => {
    const cuenta = await crearCuenta('ya-tiene');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });

    const segunda = await request(app)
      .post('/api/auth/crear-contrasena')
      .send({ email: cuenta.email, password: OTRA });

    expect(segunda.status).toBe(409);

    // Y la original sigue siendo la que vale.
    const res = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: BUENA });
    expect(res.status).toBe(200);
  });

  it('una contraseña demasiado corta no se acepta', async () => {
    const cuenta = await crearCuenta('corta');

    const res = await request(app)
      .post('/api/auth/crear-contrasena')
      .send({ email: cuenta.email, password: 'siete77' });

    expect(res.status).toBe(400);
  });

  /**
   * Bcrypt ignora en silencio lo que pase de 72 bytes: sin este tope, dos
   * contraseñas larguísimas con los mismos 72 primeros caracteres abrirían la
   * misma cuenta. Se rechaza en vez de recortarla a callar.
   */
  it('una contraseña más larga de lo que bcrypt mira se rechaza', async () => {
    const cuenta = await crearCuenta('larguisima');

    const res = await request(app)
      .post('/api/auth/crear-contrasena')
      .send({ email: cuenta.email, password: 'a'.repeat(73) });

    expect(res.status).toBe(400);
  });

  /** Su email es público y se entra por el botón de demo: nadie la reclama. */
  it('la cuenta de demostración no participa en el juego de las contraseñas', async () => {
    const creada = await request(app)
      .post('/api/auth/crear-contrasena')
      .send({ email: 'test@test.com', password: BUENA });
    expect(creada.status).toBe(403);

    const olvidada = await request(app).post('/api/auth/olvidada').send({ email: 'test@test.com' });
    expect(olvidada.status).toBe(403);
  });
});

describe('recuperar la contraseña olvidada', () => {
  beforeAll(limpiar);
  afterAll(limpiar);
  beforeEach(() => {
    enviados.length = 0;
  });

  it('el enlace del correo deja poner otra, y la vieja deja de valer', async () => {
    const cuenta = await crearCuenta('olvida');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });

    const pedida = await request(app).post('/api/auth/olvidada').send({ email: cuenta.email });
    expect(pedida.status).toBe(200);
    expect(enviados.at(-1)?.email).toBe(cuenta.email);

    const puesta = await request(app)
      .post('/api/auth/restablecer')
      .send({ token: tokenDelUltimoEnlace(), password: OTRA });
    expect(puesta.status).toBe(200);
    expect(puesta.body.token).toBeTruthy();

    const conLaNueva = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: OTRA });
    expect(conLaNueva.status).toBe(200);

    const conLaVieja = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: BUENA });
    expect(conLaVieja.status).toBe(401);
  });

  it('el enlace solo sirve una vez', async () => {
    const cuenta = await crearCuenta('un-uso');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });
    await request(app).post('/api/auth/olvidada').send({ email: cuenta.email });
    const token = tokenDelUltimoEnlace();

    const primera = await request(app).post('/api/auth/restablecer').send({ token, password: OTRA });
    expect(primera.status).toBe(200);

    const segunda = await request(app).post('/api/auth/restablecer').send({ token, password: 'tercera-clave-3' });
    expect(segunda.status).toBe(400);

    // La contraseña se queda en la del primer uso, no en la del segundo intento.
    const res = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: OTRA });
    expect(res.status).toBe(200);
  });

  /** Pedir uno nuevo tiene que matar el anterior, o basta con que se filtre uno. */
  it('pedir un enlace nuevo quema el anterior', async () => {
    const cuenta = await crearCuenta('dos-enlaces');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });

    await request(app).post('/api/auth/olvidada').send({ email: cuenta.email });
    const viejo = tokenDelUltimoEnlace();

    await request(app).post('/api/auth/olvidada').send({ email: cuenta.email });
    const nuevo = tokenDelUltimoEnlace();
    expect(nuevo).not.toBe(viejo);

    const conElViejo = await request(app).post('/api/auth/restablecer').send({ token: viejo, password: OTRA });
    expect(conElViejo.status).toBe(400);

    const conElNuevo = await request(app).post('/api/auth/restablecer').send({ token: nuevo, password: OTRA });
    expect(conElNuevo.status).toBe(200);
  });

  it('un enlace caducado no vale', async () => {
    const cuenta = await crearCuenta('caducado');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });

    // Se escribe la fila a mano con la fecha ya pasada: esperar una hora no es
    // una prueba, y adelantar el reloj del proceso afecta a todo lo demás.
    const token = 'token-de-prueba-caducado';
    await prisma.passwordReset.create({
      data: {
        userId: cuenta.id,
        tokenHash: hashTokenRestablecer(token),
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const res = await request(app).post('/api/auth/restablecer').send({ token, password: OTRA });
    expect(res.status).toBe(400);
  });

  it('un token inventado no vale', async () => {
    const res = await request(app)
      .post('/api/auth/restablecer')
      .send({ token: 'esto-no-lo-ha-emitido-nadie', password: OTRA });

    expect(res.status).toBe(400);
  });

  it('el enlace no sirve para poner una contraseña que no cumple', async () => {
    const cuenta = await crearCuenta('corta-reset');
    await request(app).post('/api/auth/crear-contrasena').send({ email: cuenta.email, password: BUENA });
    await request(app).post('/api/auth/olvidada').send({ email: cuenta.email });

    const res = await request(app)
      .post('/api/auth/restablecer')
      .send({ token: tokenDelUltimoEnlace(), password: 'corta' });

    expect(res.status).toBe(400);
  });
});

describe('cambiarla desde dentro', () => {
  beforeAll(limpiar);
  afterAll(limpiar);

  /** Deja la cuenta con contraseña y devuelve la cabecera de su sesión. */
  async function cuentaConSesion(apodo: string) {
    const cuenta = await crearCuenta(apodo);
    const res = await request(app)
      .post('/api/auth/crear-contrasena')
      .send({ email: cuenta.email, password: BUENA });
    return { ...cuenta, cabecera: { Authorization: `Bearer ${res.body.token}` } };
  }

  it('con la actual correcta se cambia, y la nueva es la que entra', async () => {
    const cuenta = await cuentaConSesion('cambia');

    const res = await request(app)
      .patch('/api/auth/contrasena')
      .set(cuenta.cabecera)
      .send({ actual: BUENA, nueva: OTRA });

    expect(res.status).toBe(204);

    const conLaNueva = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: OTRA });
    expect(conLaNueva.status).toBe(200);

    const conLaVieja = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: BUENA });
    expect(conLaVieja.status).toBe(401);
  });

  /**
   * Un móvil desbloqueado encima de la mesa no debería bastar para dejar a su
   * dueño fuera de su propia cuenta.
   */
  it('sin la contraseña actual no se cambia, aunque la sesión esté abierta', async () => {
    const cuenta = await cuentaConSesion('sin-actual');

    const res = await request(app)
      .patch('/api/auth/contrasena')
      .set(cuenta.cabecera)
      .send({ actual: 'me-la-invento-9', nueva: OTRA });

    expect(res.status).toBe(401);

    const sigueLaBuena = await request(app).post('/api/auth/login').send({ email: cuenta.email, password: BUENA });
    expect(sigueLaBuena.status).toBe(200);
  });

  it('poner la misma que ya tenías se avisa en vez de hacer como que sí', async () => {
    const cuenta = await cuentaConSesion('misma');

    const res = await request(app)
      .patch('/api/auth/contrasena')
      .set(cuenta.cabecera)
      .send({ actual: BUENA, nueva: BUENA });

    expect(res.status).toBe(400);
  });

  it('sin sesión no se cambia nada', async () => {
    const res = await request(app).patch('/api/auth/contrasena').send({ actual: BUENA, nueva: OTRA });

    expect(res.status).toBe(401);
  });
});

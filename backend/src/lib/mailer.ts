import { Resend } from 'resend';

// Render bloquea/no permite tráfico SMTP saliente de forma fiable, lo que dejaba la conexión a
// Gmail colgada. Resend envía por HTTPS (puerto 443), que nunca está bloqueado.
const FROM_ADDRESS = 'LIGHT WEIGHT <onboarding@resend.dev>';

/**
 * Qué ha pasado de verdad con el correo.
 *
 * - `user`   — ha salido al buzón de quien lo pidió. Es el destino final, y solo
 *              funciona con un dominio propio verificado en Resend.
 * - `relay`  — ha salido al buzón de quien administra, porque el remitente de
 *              pruebas de Resend solo entrega al dueño de la cuenta. El enlace se
 *              pasa a mano.
 * - `log`    — no hay `RESEND_API_KEY`: no se ha enviado nada y el enlace está en
 *              el log del servidor. Es lo que permite desarrollar en local.
 *
 * Para quien lo pidió, `relay` y `log` son lo mismo (tiene que pedir el enlace);
 * la diferencia es solo dónde lo encuentra quien administra.
 */
export type EntregaEmail = 'user' | 'relay' | 'log';

/**
 * A dónde se reencamina todo el correo mientras no haya dominio verificado.
 *
 * Se sigue leyendo el nombre antiguo porque es el que está puesto en el entorno
 * de producción: renombrar la variable allí y desplegar son dos cosas que no
 * pasan a la vez, y entre una y otra nadie podría recuperar su contraseña.
 */
function relayTo(): string | undefined {
  return (process.env.EMAIL_RELAY_TO ?? process.env.LOGIN_CODE_RELAY_TO)?.trim() || undefined;
}

/**
 * Envía el enlace para poner una contraseña nueva.
 *
 * Con el reenvío puesto, TODOS los enlaces van a esa dirección en vez de a la de
 * cada usuario. Es el apaño mientras no haya dominio verificado: el correo sale
 * de verdad y llega a un buzón, en vez de quedarse en un log.
 *
 * En cuanto el dominio esté verificado, se borra esa variable y los enlaces
 * empiezan a ir a su destinatario real sin tocar código.
 */
export async function sendPasswordResetEmail(userEmail: string, enlace: string): Promise<EntregaEmail> {
  const client = getClient();
  if (!client) {
    // Una sola línea y con una marca fácil de buscar en el visor de logs.
    console.warn(`[RESET-CONTRASENA] ${userEmail} -> ${enlace}`);
    return 'log';
  }

  const relay = relayTo();
  const mode: EntregaEmail = relay ? 'relay' : 'user';
  const message = mode === 'relay' ? relayMessage(userEmail, enlace) : userMessage(enlace);

  const { error } = await client.emails.send({
    from: FROM_ADDRESS,
    to: relay || userEmail,
    ...message,
  });

  if (error) throw new Error(`Resend: ${error.message}`);

  // También al log: si el correo tarda o se pierde, el enlace sigue estando a mano.
  if (mode === 'relay') console.warn(`[RESET-CONTRASENA] ${userEmail} -> ${enlace}`);

  return mode;
}

/** El correo que recibe quien ha olvidado su contraseña. */
function userMessage(enlace: string) {
  return {
    subject: 'Cambia tu contraseña — LIGHT WEIGHT',
    html: shell(
      'Cambia tu contraseña',
      'Has pedido cambiar la contraseña de Light Weight. Entra aquí y elige una nueva:',
      boton(enlace),
      'El enlace caduca en una hora y solo sirve una vez. Si no has pedido nada, ignora este correo: tu contraseña sigue siendo la de siempre.',
    ),
    text:
      `Cambia tu contraseña\n\nHas pedido cambiar la contraseña de Light Weight. Entra aquí y elige una nueva:\n\n${enlace}\n\n` +
      'El enlace caduca en una hora y solo sirve una vez. Si no has pedido nada, ignora este correo: tu contraseña sigue siendo la de siempre.',
  };
}

/**
 * El correo que recibe quien administra cuando el correo se reencamina.
 *
 * El email de quien lo pidió va en el asunto y en grande en el cuerpo: llegando
 * varios seguidos, saber de quién es cada uno es lo primero que hace falta.
 */
function relayMessage(userEmail: string, enlace: string) {
  return {
    subject: `Cambio de contraseña para ${userEmail} — LIGHT WEIGHT`,
    html: shell(
      `Enlace para ${userEmail}`,
      'Ha pedido cambiar su contraseña. Pásale este enlace; caduca en una hora y solo sirve una vez:',
      boton(enlace),
      'Si no esperabas esta petición, no hagas nada: sin el enlace nadie cambia ninguna contraseña.',
    ),
    text:
      `Cambio de contraseña para ${userEmail}\n\n` +
      `Ha pedido cambiar su contraseña. Pásale este enlace; caduca en una hora y solo sirve una vez:\n\n${enlace}\n\n` +
      'Si no esperabas esta petición, no hagas nada: sin el enlace nadie cambia ninguna contraseña.',
  };
}

/**
 * El enlace, como botón y como texto debajo.
 *
 * Repetido a propósito: hay clientes de correo que no pintan el botón, y otros
 * que recortan la URL visible. Quien no pueda pulsar tiene que poder copiarla.
 */
function boton(enlace: string): string {
  return `
        <p style="margin:0 0 20px;">
          <a href="${enlace}" style="display:inline-block;background:#ffbf00;color:#0a0b0d;padding:14px 28px;border-radius:999px;font-weight:700;font-size:15px;text-decoration:none;">
            Elegir contraseña nueva
          </a>
        </p>
        <p style="margin:0 0 24px;color:#98a0ae;font-size:13px;word-break:break-all;">${enlace}</p>`;
}

/** La misma caja para los dos correos. */
function shell(title: string, intro: string, cuerpo: string, footer: string): string {
  return `
      <div style="background:#0a0b0d;color:#f1f3f7;padding:32px;font-family:Archivo,system-ui,sans-serif;">
        <h2 style="color:#ffbf00;margin:0 0 16px;font-size:20px;">${title}</h2>
        <p style="margin:0 0 20px;color:#98a0ae;font-size:15px;line-height:1.5;">${intro}</p>
        ${cuerpo}
        <p style="margin:0;color:#666e7c;font-size:13px;line-height:1.5;">${footer}</p>
      </div>
    `;
}

function getClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  return apiKey ? new Resend(apiKey) : null;
}

/**
 * Una línea al arrancar diciendo cómo va a entregar el correo.
 *
 * Existe porque «no me llega el correo» tiene tres causas posibles —falta la API
 * key, sobra el reenvío, o el dominio no está verificado— y desde fuera las tres
 * se ven igual. Con esto, el log del servidor lo dice sin tener que adivinar.
 * Nunca imprime la API key, solo si está o no.
 */
export function describeMailConfig(): string {
  const hasKey = !!process.env.RESEND_API_KEY?.trim();
  const relay = relayTo();

  if (!hasKey) {
    return '[mailer] SIN RESEND_API_KEY: no se envía nada, los enlaces se escriben aquí como [RESET-CONTRASENA].';
  }
  if (relay) {
    return `[mailer] API key OK · reenvío activo: TODO el correo va a ${relay}, no a cada usuario.`;
  }
  return (
    '[mailer] API key OK · SIN reenvío: cada correo se envía a su usuario. ' +
    `Con el remitente ${FROM_ADDRESS} esto solo funciona si el dominio está verificado en Resend; ` +
    'si no, fallará para todo el mundo menos para el dueño de la cuenta. ' +
    'Define EMAIL_RELAY_TO para que llegue todo a un buzón.'
  );
}

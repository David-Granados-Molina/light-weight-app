import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ExerciseLoader } from '../../../shared/components/exercise-loader/exercise-loader';

/** El mismo mínimo que valida el servidor: avisar antes evita el viaje. */
const MIN_PASSWORD = 8;

/**
 * El destino del enlace que llega por correo.
 *
 * No lleva guard. `guestGuard` echaría de aquí a quien tenga la sesión abierta en
 * ese mismo móvil, que es justo quien más fácil lo tiene para pulsar el enlace, y
 * `authGuard` echaría a quien no la tenga, que es el caso normal. El permiso para
 * estar en esta pantalla es el token del enlace, no la sesión.
 */
@Component({
  selector: 'app-restablecer',
  imports: [ExerciseLoader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restablecer.html',
  styleUrl: './restablecer.css',
})
export class Restablecer {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  /**
   * El token sale de la URL una sola vez, del `snapshot`.
   *
   * A esta pantalla solo se llega desde un enlace del correo, así que no hay
   * navegación interna que cambie el parámetro sin recrear el componente.
   */
  private readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';

  readonly password = signal('');
  readonly repetida = signal('');
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);
  readonly verPassword = signal(false);

  /** En el móvil, escribir a ciegas una contraseña larga es la mitad de los fallos. */
  readonly minPassword = MIN_PASSWORD;

  /**
   * Un enlace recortado por el cliente de correo llega aquí sin token. Se dice
   * antes de pedir nada: rellenar dos campos para que falle al enviarlos es
   * hacerle perder el rato a quien ya está teniendo un mal día.
   */
  readonly faltaToken = this.token.length === 0;

  /** Cuando el servidor dice que el enlace ya no vale, no hay nada que reintentar. */
  readonly enlaceMuerto = signal(false);

  readonly noCoinciden = computed(
    () => this.repetida().length > 0 && this.password() !== this.repetida(),
  );

  readonly puedeGuardar = computed(
    () =>
      this.password().length >= MIN_PASSWORD &&
      this.password() === this.repetida() &&
      !this.loading() &&
      !this.enlaceMuerto(),
  );

  onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
  }

  onRepetidaInput(event: Event): void {
    this.repetida.set((event.target as HTMLInputElement).value);
  }

  alternarVer(): void {
    this.verPassword.update((visible) => !visible);
  }

  guardar(): void {
    if (!this.puedeGuardar()) return;

    this.loading.set(true);
    this.error.set(null);
    this.authService.restablecer(this.token, this.password()).subscribe({
      // El servidor devuelve sesión abierta: ya está dentro, no hay que volver a
      // escribir lo que acaba de elegir.
      next: () => this.router.navigateByUrl('/inicio'),
      error: (err) => {
        this.loading.set(false);
        const estado = (err as { status?: number })?.status;

        // Un 400 aquí es el enlace, no la contraseña —el largo se comprueba antes
        // de enviar—, así que se cierra el formulario y se ofrece pedir otro.
        if (estado === 400) this.enlaceMuerto.set(true);

        this.error.set(this.mensajeDe(err, 'No se ha podido cambiar la contraseña. Inténtalo de nuevo.'));
      },
    });
  }

  irALogin(): void {
    if (this.loading()) return;
    this.router.navigateByUrl('/login');
  }

  /** El backend ya redacta los mensajes útiles ("Este enlace ya no vale…"); se respetan. */
  private mensajeDe(err: unknown, fallback: string): string {
    const apiError = (err as { error?: { error?: unknown } })?.error?.error;
    return typeof apiError === 'string' ? apiError : fallback;
  }
}

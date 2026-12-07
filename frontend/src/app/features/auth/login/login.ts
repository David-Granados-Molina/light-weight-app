import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { WorkoutDraftStore } from '../../../core/services/workout-draft.store';
import { ExerciseLoader } from '../../../shared/components/exercise-loader/exercise-loader';

/**
 * `entrar` es el camino normal. `crear` solo aparece cuando el servidor dice que
 * esa cuenta todavía no tiene contraseña, y `olvidada` cuando se pide el enlace.
 */
type Paso = 'entrar' | 'crear' | 'olvidada';

/** El mismo mínimo que valida el servidor: avisar antes evita el viaje. */
const MIN_PASSWORD = 8;

@Component({
  selector: 'app-login',
  imports: [ExerciseLoader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly passwordInput = viewChild<ElementRef<HTMLInputElement>>('passwordInput');

  /**
   * Por qué se cerró la última sesión. Solo se dice cuando la cerró el
   * servidor: aterrizar aquí sin explicación, a mitad de un entreno, parece un
   * fallo de la aplicación.
   */
  readonly sesionRechazada = signal(this.authService.motivoDelCierre() === 'rechazada');

  /** Solo se promete lo que hay: el aviso del entreno guardado, si lo hay. */
  readonly entrenoAMedias = inject(WorkoutDraftStore).hasInProgress;

  readonly paso = signal<Paso>('entrar');
  readonly email = signal('');
  readonly password = signal('');
  readonly repetida = signal('');
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly loading = signal(false);

  /** En el móvil, escribir a ciegas una contraseña larga es la mitad de los fallos. */
  readonly verPassword = signal(false);

  /**
   * Si el enlace de recuperación le va a llegar al usuario o solo al
   * administrador. Mientras no haya un dominio propio verificado en Resend el
   * correo no sale a su destinatario, y la pantalla lo dice en vez de mandar a
   * nadie a mirar un buzón donde no hay nada.
   */
  readonly entregado = signal(true);

  readonly minPassword = MIN_PASSWORD;

  private get emailLimpio(): string {
    return this.email().trim();
  }

  readonly puedeEntrar = computed(
    () => this.emailLimpio.length > 0 && this.password().length > 0 && !this.loading(),
  );

  /** Las dos iguales y con largo suficiente: lo mismo que mirará el servidor. */
  readonly puedeCrear = computed(
    () =>
      this.emailLimpio.length > 0 &&
      this.password().length >= MIN_PASSWORD &&
      this.password() === this.repetida() &&
      !this.loading(),
  );

  readonly puedePedirEnlace = computed(() => this.emailLimpio.length > 0 && !this.loading());

  /**
   * El aviso de que las dos no coinciden, solo cuando ya hay algo escrito en la
   * segunda: sale mientras se teclea y regañar desde la primera letra sobra.
   */
  readonly noCoinciden = computed(
    () => this.repetida().length > 0 && this.password() !== this.repetida(),
  );

  constructor() {
    // Dicho una vez, ya está dicho: no vuelve a salir en la siguiente visita.
    this.authService.olvidarMotivo();

    // Al pedir crear la contraseña, el foco va al campo: es lo único que queda.
    effect(() => {
      if (this.paso() === 'crear') this.passwordInput()?.nativeElement.focus();
    });
  }

  onEmailInput(event: Event): void {
    this.email.set((event.target as HTMLInputElement).value);
  }

  onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
  }

  onRepetidaInput(event: Event): void {
    this.repetida.set((event.target as HTMLInputElement).value);
  }

  alternarVer(): void {
    this.verPassword.update((visible) => !visible);
  }

  entrar(): void {
    if (!this.puedeEntrar()) return;

    this.loading.set(true);
    this.error.set(null);
    this.authService.login(this.emailLimpio, this.password()).subscribe({
      next: () => this.router.navigateByUrl('/inicio'),
      error: (err) => {
        this.loading.set(false);

        // 409 no es un fallo del usuario: es una cuenta que viene del acceso por
        // código y todavía no tiene contraseña. Se le ofrece crearla sin que
        // tenga que entender nada de lo que ha cambiado por debajo.
        if (this.estadoDe(err) === 409) {
          this.password.set('');
          this.repetida.set('');
          this.notice.set('Esta cuenta todavía no tiene contraseña. Elige una y entras.');
          this.paso.set('crear');
          return;
        }

        this.error.set(this.mensajeDe(err, 'No se ha podido entrar. Inténtalo de nuevo.'));
      },
    });
  }

  crear(): void {
    if (!this.puedeCrear()) return;

    this.loading.set(true);
    this.error.set(null);
    this.authService.crearContrasena(this.emailLimpio, this.password()).subscribe({
      next: () => this.router.navigateByUrl('/inicio'),
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.mensajeDe(err, 'No se ha podido crear la contraseña. Inténtalo de nuevo.'));
      },
    });
  }

  pedirEnlace(): void {
    if (!this.puedePedirEnlace()) return;

    this.loading.set(true);
    this.error.set(null);
    this.authService.olvidada(this.emailLimpio).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.entregado.set(res.entregado);
        this.notice.set(res.message);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.mensajeDe(err, 'No se ha podido enviar el email. Inténtalo de nuevo.'));
      },
    });
  }

  irAOlvidada(): void {
    if (this.loading()) return;
    this.paso.set('olvidada');
    this.password.set('');
    this.repetida.set('');
    this.error.set(null);
    this.notice.set(null);
    this.entregado.set(true);
  }

  volverAEntrar(): void {
    if (this.loading()) return;
    this.paso.set('entrar');
    this.password.set('');
    this.repetida.set('');
    this.error.set(null);
    this.notice.set(null);
  }

  loginAsTestUser(): void {
    if (this.loading()) return;

    this.loading.set(true);
    this.error.set(null);
    this.authService.loginAsTestUser().subscribe({
      next: () => this.router.navigateByUrl('/inicio'),
      error: () => {
        this.loading.set(false);
        this.error.set('No se ha podido entrar con la cuenta de prueba.');
      },
    });
  }

  /** Lo que se dice mientras la pantalla está bloqueada. */
  readonly textoDeEspera = computed(() => {
    switch (this.paso()) {
      case 'crear':
        return 'Guardando tu contraseña…';
      case 'olvidada':
        return 'Enviando el enlace…';
      default:
        return 'Iniciando sesión…';
    }
  });

  private estadoDe(err: unknown): number | undefined {
    return (err as { status?: number })?.status;
  }

  /** El backend ya redacta los mensajes útiles ("Ese email no tiene acceso…"); se respetan. */
  private mensajeDe(err: unknown, fallback: string): string {
    const apiError = (err as { error?: { error?: unknown } })?.error?.error;
    return typeof apiError === 'string' ? apiError : fallback;
  }
}

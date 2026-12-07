import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sexo } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { ThemeMode, ThemeService } from '../../core/services/theme.service';
import { AvatarService } from '../../core/services/avatar.service';
import { AVATAR_IDS, avatarSrc } from '../../core/utils/avatar';
import { AppAvatar } from '../../shared/components/avatar/avatar';

/** El mismo mínimo que valida el servidor: avisar antes evita el viaje. */
const MIN_PASSWORD = 8;

const THEME_OPTIONS = [
  { color: '#ffbf00', label: 'Ámbar' },
  { color: '#ba5a6e', label: 'Rosa' },
  { color: '#9d1d1d', label: 'Rojo' },
  { color: '#32673d', label: 'Verde' },
  { color: '#005492', label: 'Azul' },
  { color: '#69418b', label: 'Morado' },
  { color: '#9c9c9c', label: 'Gris' },
  { color: '#5fa990', label: 'Menta' },
];

@Component({
  selector: 'app-profile',
  imports: [RouterLink, AppAvatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.html',
  styleUrl: './profile.css',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closePreview()',
  },
})
export class Profile implements OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly themeService = inject(ThemeService);
  private readonly avatarService = inject(AvatarService);

  private readonly user = this.authService.currentUser;

  readonly name = signal('');
  readonly email = computed(() => this.user()?.email ?? '');
  readonly isAdmin = computed(() => this.user()?.isAdmin ?? false);
  readonly avatarId = signal<string | null>(null);
  readonly themeColor = signal('#ffbf00');
  readonly sexo = signal<Sexo>('no_indicado');
  readonly initial = computed(() => (this.name().charAt(0) || '?').toUpperCase());

  readonly avatarIds = AVATAR_IDS;
  readonly themeOptions = THEME_OPTIONS;
  readonly sexoOptions: { key: Sexo; label: string }[] = [
    { key: 'no_indicado', label: 'Sin indicar' },
    { key: 'hombre', label: 'Hombre' },
    { key: 'mujer', label: 'Mujer' },
  ];

  selectSexo(sexo: Sexo): void {
    this.tocado.set(true);
    this.sexo.set(sexo);
    this.success.set(false);
  }

  /** Claro / oscuro / el que diga el sistema. */
  readonly themeMode = this.themeService.mode;

  readonly themeModeOptions: { key: ThemeMode; label: string }[] = [
    { key: 'system', label: 'Sistema' },
    { key: 'light', label: 'Claro' },
    { key: 'dark', label: 'Oscuro' },
  ];

  selectThemeMode(mode: ThemeMode): void {
    this.themeService.set(mode);
  }

  readonly avatarMenuOpen = signal(false);
  readonly themeMenuOpen = signal(false);
  readonly previewOpen = signal(false);
  readonly lightboxSrc = signal<string | null>(null);

  readonly currentThemeLabel = computed(
    () => this.themeOptions.find((t) => t.color === this.themeColor())?.label ?? 'Tema',
  );

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal(false);

  /**
   * No se guarda un perfil que no se ha llegado a leer: si el servidor no ha
   * contestado todavía, los campos están vacíos y guardarlos borraría el avatar
   * y el color de verdad.
   */
  readonly canSave = computed(() => !!this.user() && this.name().trim().length >= 2 && !this.saving());

  /** Una vez tocado el formulario, lo que llegue del servidor ya no lo pisa. */
  private readonly tocado = signal(false);

  private blobUrl: string | null = null;

  constructor() {
    effect(() => {
      const user = this.user();
      if (!user || this.tocado()) return;

      this.name.set(user.name);
      this.avatarId.set(user.avatarUrl);
      this.themeColor.set(user.themeColor ?? '#ffbf00');
      this.sexo.set(user.sex);
    });
  }

  ngOnDestroy(): void {
    this.revokeBlobUrl();
  }

  onNameInput(event: Event): void {
    this.tocado.set(true);
    this.name.set((event.target as HTMLInputElement).value);
    this.success.set(false);
  }

  toggleAvatarMenu(): void {
    this.avatarMenuOpen.update((open) => !open);
    this.themeMenuOpen.set(false);
  }

  toggleThemeMenu(): void {
    this.themeMenuOpen.update((open) => !open);
    this.avatarMenuOpen.set(false);
  }

  selectAvatar(id: string | null): void {
    this.tocado.set(true);
    this.avatarId.set(id);
    this.avatarMenuOpen.set(false);
    this.success.set(false);
  }

  selectColor(color: string): void {
    this.tocado.set(true);
    this.themeColor.set(color);
    this.themeMenuOpen.set(false);
    this.success.set(false);
  }

  onDocumentClick(event: Event): void {
    const target = event.target as HTMLElement;
    if (target.closest('.prof-dropdown')) return;
    this.avatarMenuOpen.set(false);
    this.themeMenuOpen.set(false);
  }

  openPreview(): void {
    this.previewOpen.set(true);
    this.loadLightboxSrc();
  }

  closePreview(): void {
    this.previewOpen.set(false);
  }

  save(): void {
    if (!this.canSave()) return;

    this.saving.set(true);
    this.error.set(null);
    this.authService
      .updateProfile({
        name: this.name().trim(),
        avatarUrl: this.avatarId(),
        themeColor: this.themeColor(),
        sex: this.sexo(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.success.set(true);
        },
        error: () => {
          this.saving.set(false);
          this.error.set('No se ha podido guardar los cambios.');
        },
      });
  }

  // --- Contraseña ----------------------------------------------------------

  /**
   * Cerrado de entrada: cambiar la contraseña es algo que se hace una vez al
   * año, y tres campos abiertos en una pantalla que es sobre todo de apariencia
   * pesan más de lo que valen.
   */
  readonly passwordAbierto = signal(false);

  readonly actual = signal('');
  readonly nueva = signal('');
  readonly nuevaRepetida = signal('');
  readonly verPassword = signal(false);
  readonly guardandoPassword = signal(false);
  readonly passwordError = signal<string | null>(null);
  readonly passwordGuardada = signal(false);

  readonly minPassword = MIN_PASSWORD;

  readonly nuevaNoCoincide = computed(
    () => this.nuevaRepetida().length > 0 && this.nueva() !== this.nuevaRepetida(),
  );

  readonly puedeCambiarPassword = computed(
    () =>
      this.actual().length > 0 &&
      this.nueva().length >= MIN_PASSWORD &&
      this.nueva() === this.nuevaRepetida() &&
      !this.guardandoPassword(),
  );

  togglePassword(): void {
    this.passwordAbierto.update((abierto) => !abierto);
    if (!this.passwordAbierto()) this.limpiarPassword();
  }

  alternarVerPassword(): void {
    this.verPassword.update((visible) => !visible);
  }

  onActualInput(event: Event): void {
    this.actual.set((event.target as HTMLInputElement).value);
    this.passwordError.set(null);
    this.passwordGuardada.set(false);
  }

  onNuevaInput(event: Event): void {
    this.nueva.set((event.target as HTMLInputElement).value);
    this.passwordError.set(null);
    this.passwordGuardada.set(false);
  }

  onNuevaRepetidaInput(event: Event): void {
    this.nuevaRepetida.set((event.target as HTMLInputElement).value);
    this.passwordError.set(null);
    this.passwordGuardada.set(false);
  }

  cambiarPassword(): void {
    if (!this.puedeCambiarPassword()) return;

    this.guardandoPassword.set(true);
    this.passwordError.set(null);
    this.authService.cambiarContrasena({ actual: this.actual(), nueva: this.nueva() }).subscribe({
      next: () => {
        this.guardandoPassword.set(false);
        this.passwordGuardada.set(true);

        // Las tres cajas se vacían y el apartado se cierra: dejar la contraseña
        // nueva escrita y a la vista en el móvil de alguien no tiene sentido.
        this.limpiarPassword();
        this.passwordAbierto.set(false);
      },
      error: (err) => {
        this.guardandoPassword.set(false);
        const apiError = (err as { error?: { error?: unknown } })?.error?.error;
        this.passwordError.set(
          typeof apiError === 'string' ? apiError : 'No se ha podido cambiar la contraseña.',
        );
      },
    });
  }

  private limpiarPassword(): void {
    this.actual.set('');
    this.nueva.set('');
    this.nuevaRepetida.set('');
    this.verPassword.set(false);
    this.passwordError.set(null);
  }

  logout(): void {
    this.authService.logout();
  }

  private loadLightboxSrc(): void {
    const id = this.avatarId();
    if (!id) return;

    const raw = this.avatarService.getRaw(id)();
    if (raw) {
      this.buildBlobUrl(raw);
      return;
    }

    // SVG not yet in cache — wait one tick and retry via the signal
    const src = avatarSrc(id);
    if (!src) return;
    fetch(src)
      .then((r) => r.text())
      .then((text) => this.buildBlobUrl(text))
      .catch(() => {});
  }

  private async buildBlobUrl(raw: string): Promise<void> {
    const origin = window.location.origin;
    let processed = raw.replace(/currentColor/g, this.themeColor());

    // SVGs inside <img> blobs cannot make external network requests.
    // Find relative href="/..." image paths and inline them as base64 data URIs.
    for (const m of [...processed.matchAll(/href="(\/[^"]+)"/g)]) {
      try {
        const resp = await fetch(`${origin}${m[1]}`);
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          resp.blob().then((b) => reader.readAsDataURL(b));
        });
        processed = processed.replace(`href="${m[1]}"`, `href="${dataUrl}"`);
      } catch { /* skip if unreachable */ }
    }

    processed = processed.replace(/<image\b/g, '<image image-rendering="crispEdges"');
    this.revokeBlobUrl();
    this.blobUrl = URL.createObjectURL(new Blob([processed], { type: 'image/svg+xml' }));
    this.lightboxSrc.set(this.blobUrl);
  }

  private revokeBlobUrl(): void {
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
  }
}

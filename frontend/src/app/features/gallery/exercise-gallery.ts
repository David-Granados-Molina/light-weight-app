import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, of, startWith, switchMap } from 'rxjs';
import { DomSanitizer } from '@angular/platform-browser';
import { AuthService } from '../../core/services/auth.service';
import { ExerciseService } from '../../core/services/exercise.service';
import {
  BusquedaEjercicios,
  Category,
  Difficulty,
  Exercise,
  ExerciseProfile,
  ExerciseType,
  FreeExerciseImage,
  InputType,
} from '../../core/models/exercise.model';
import { CATEGORY_COLOR, CATEGORY_LABEL, INPUT_TYPE_LABEL, TYPE_LABEL } from '../../core/models/labels';
import { videoEmbedUrl } from '../../core/utils/video';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { ImageLightbox } from '../../shared/components/image-lightbox/image-lightbox';

type Filtro = 'todos' | 'mios' | Category;

const POR_PAGINA = 40;

/** Cuánto se espera a que deje de teclear antes de preguntar al servidor. */
const ESPERA_TECLEO = 250;

/** Lo más que el servidor da de una vez; al recargar no se pide más que esto. */
const TOPE_SERVIDOR = 500;

interface Tarjeta {
  exercise: Exercise;
  profile: ExerciseProfile | null;
  imagen: string | null;
}

const DIFICULTADES: { value: Difficulty; label: string }[] = [
  { value: 'iniciacion', label: 'Iniciación' },
  { value: 'intermedio', label: 'Intermedio' },
  { value: 'avanzado', label: 'Avanzado' },
];

/** Ancho máximo al que se reduce una imagen subida antes de guardarla. */
const ANCHO_MAX = 640;
const CALIDAD = 0.72;

@Component({
  selector: 'app-exercise-gallery',
  imports: [FormsModule, ConfirmDialog, ImageLightbox],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './exercise-gallery.html',
  styleUrl: './exercise-gallery.css',
})
export class ExerciseGallery {
  private readonly exerciseService = inject(ExerciseService);
  private readonly authService = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly categoryColor = CATEGORY_COLOR;
  readonly categoryLabel = CATEGORY_LABEL;
  readonly typeLabel = TYPE_LABEL;
  readonly inputTypeLabel = INPUT_TYPE_LABEL;
  readonly dificultades = DIFICULTADES;

  readonly isAdmin = computed(() => this.authService.currentUser()?.isAdmin ?? false);

  /** Los que ha creado este usuario: no los ve nadie más y los lleva él. */
  esMio(exercise: Exercise): boolean {
    return !!exercise.createdById && exercise.createdById === this.authService.currentUser()?.id;
  }

  /**
   * Quién puede cambiar o borrar un ejercicio: su autor, y los del catálogo
   * común —que no tienen autor— quien administra.
   */
  puedeGestionar(exercise: Exercise): boolean {
    return exercise.createdById ? this.esMio(exercise) : this.isAdmin();
  }

  /** El del ejercicio abierto; al crear uno nuevo, siempre se puede. */
  readonly puedeEditarAbierto = computed(() => {
    if (this.creando()) return true;
    const abierta = this.abierta();
    return !!abierta && this.puedeGestionar(abierta.exercise);
  });

  readonly esMioAbierto = computed(() => {
    const abierta = this.abierta();
    return !!abierta && this.esMio(abierta.exercise);
  });

  /** Solo la parte del catálogo que se está enseñando: el resto sigue en el servidor. */
  readonly catalog = signal<Exercise[]>([]);
  readonly total = signal(0);
  readonly trayendoMas = signal(false);
  readonly profiles = signal<ExerciseProfile[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly filtro = signal<Filtro>('todos');
  readonly busqueda = signal('');

  readonly filtroChips: { key: Filtro; label: string }[] = [
    { key: 'todos', label: 'Todos' },
    { key: 'gym', label: 'Gym' },
    { key: 'calistenia', label: 'Calistenia' },
    { key: 'mios', label: 'Míos' },
  ];

  readonly tarjetas = computed<Tarjeta[]>(() => {
    const porEjercicio = new Map(this.profiles().map((p) => [p.exerciseId, p]));

    return this.catalog().map((exercise) => {
      const profile = porEjercicio.get(exercise.id) ?? null;
      return {
        exercise,
        profile,
        imagen: profile?.imageData ?? profile?.imageUrl ?? exercise.imageUrl ?? null,
      };
    });
  });

  /** Solo decide si hace falta la atribución: cuenta las imágenes que se están viendo. */
  readonly conImagen = computed(() => this.tarjetas().some((t) => t.imagen));

  readonly quedanMas = computed(() => this.catalog().length < this.total());

    /* --- Imagen ampliada ------------------------------------------------------- */

  readonly lightbox = signal<{ src: string; alt: string } | null>(null);

  ampliar(tarjeta: Tarjeta, event: Event): void {
    event.stopPropagation();
    if (!tarjeta.imagen) return;
    this.lightbox.set({ src: tarjeta.imagen, alt: tarjeta.exercise.name });
  }

  /** La de la ficha abierta, que puede ser una recién elegida y aún sin guardar. */
  ampliarPrevia(): void {
    const src = this.imagenPrevia();
    if (!src) return;
    this.lightbox.set({ src, alt: this.formNombre() });
  }

  cerrarLightbox(): void {
    this.lightbox.set(null);
  }


  /* --- Ficha abierta -------------------------------------------------------- */

  readonly abierta = signal<Tarjeta | null>(null);
  readonly guardando = signal(false);
  readonly guardarError = signal<string | null>(null);

  readonly formImagen = signal<string | null>(null);
  readonly formImagenUrl = signal<string | null>(null);
  readonly formImagenAutor = signal<string | null>(null);
  readonly formImagenLicencia = signal<string | null>(null);
  readonly formVideo = signal('');
  readonly formDescripcion = signal('');
  readonly formConsejos = signal('');
  readonly formMaterial = signal('');
  readonly formDificultad = signal<Difficulty | ''>('');

  readonly formNombre = signal('');
  readonly formCategoria = signal<Category>('gym');
  readonly formTipo = signal<ExerciseType>('empuje');
  readonly formModo = signal<InputType>('peso');

  readonly tipos: ExerciseType[] = ['empuje', 'tiron', 'pierna', 'core', 'cardio'];
  readonly modos: InputType[] = ['peso', 'reps', 'tiempo', 'emom', 'min'];
  readonly categorias: Category[] = ['gym', 'calistenia'];

  /** Vídeo de la ficha, listo para incrustar; null si el enlace no se puede ver aquí dentro. */
  readonly videoEmbed = computed(() => {
    const embed = videoEmbedUrl(this.formVideo());
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  });

  /** Puesta a true, el guardado borra la imagen del catálogo de ese ejercicio. */
  readonly quitandoDelCatalogo = signal(false);

  /** La del catálogo, que se ve mientras no haya una propia. */
  readonly imagenDelCatalogo = computed(() => {
    if (this.creando() || this.quitandoDelCatalogo()) return null;
    return this.abierta()?.exercise.imageUrl ?? null;
  });

  readonly imagenPrevia = computed(() => this.formImagen() ?? this.formImagenUrl() ?? this.imagenDelCatalogo());

  readonly imagenEsDelCatalogo = computed(() => !this.formImagen() && !this.formImagenUrl() && !!this.imagenDelCatalogo());

  /* --- Buscador de imágenes libres ------------------------------------------ */

  private readonly tecleado = new Subject<string>();

  private readonly consultas = new Subject<number>();
  private paginaEnCurso?: Subscription;

  readonly consultaImagen = signal('');
  readonly buscandoImagen = signal(false);
  readonly candidatos = signal<FreeExerciseImage[]>([]);
  readonly sinCandidatos = signal(false);

  /* --- Alta y baja ---------------------------------------------------------- */

  readonly creando = signal(false);
  readonly borrarTarget = signal<Exercise | null>(null);
  readonly borrarError = signal<string | null>(null);

  readonly borrarMensaje = computed(() => {
    const target = this.borrarTarget();
    if (!target) return '';
    return this.esMio(target)
      ? `Se eliminará «${target.name}» de tu galería. Solo se puede si no lo usa ningún entreno ni ninguna rutina tuyos.`
      : `Se eliminará «${target.name}» del catálogo común, para todos los usuarios. Solo se puede si no lo usa ningún entreno ni ninguna rutina.`;
  });

  constructor() {
    // Se busca mientras se escribe: el debounce evita una petición por tecla y
    // switchMap tira la respuesta de lo que ya no se está buscando.
    this.tecleado
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        switchMap((consulta) =>
          consulta.length < 2
            ? of(null)
            : this.exerciseService.searchFreeImages(consulta).pipe(catchError(() => of([] as FreeExerciseImage[]))),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((lista) => {
        this.buscandoImagen.set(false);
        this.candidatos.set(lista ?? []);
        this.sinCandidatos.set(lista !== null && lista.length === 0);
      });

    // Cada cambio de texto o de chip es una consulta al servidor. switchMap
    // descarta la respuesta de la que ya no vale, y se cancela también la
    // página que estuviera llegando: pegarla a una lista nueva la corrompería.
    this.consultas
      .pipe(
        startWith(POR_PAGINA),
        debounceTime(ESPERA_TECLEO),
        switchMap((limite) => {
          this.paginaEnCurso?.unsubscribe();
          this.trayendoMas.set(false);
          this.loading.set(true);
          this.loadError.set(false);
          return this.exerciseService.buscar(this.criterios(0, limite)).pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((pagina) => {
        this.loading.set(false);
        if (!pagina) {
          this.loadError.set(true);
          return;
        }
        this.catalog.set(pagina.items);
        this.total.set(pagina.total);
      });

    this.cargarFichas();
  }

  private criterios(offset: number, limit: number = POR_PAGINA): BusquedaEjercicios {
    const filtro = this.filtro();
    return {
      q: this.busqueda(),
      category: filtro === 'gym' || filtro === 'calistenia' ? filtro : undefined,
      soloMios: filtro === 'mios',
      limit,
      offset,
    };
  }

  private cargarFichas(): void {
    this.exerciseService.getProfiles().subscribe({
      next: (lista) => this.profiles.set(lista),
      error: () => this.profiles.set([]),
    });
  }

  /**
   * Tras crear o cambiar un ejercicio se vuelve a pedir lo que ya se está
   * viendo, en vez de colarlo a mano: el servidor ya sabe si encaja con el
   * filtro y en qué sitio del orden va, y meterlo a ojo desplazaría las páginas
   * que quedan por traer.
   */
  private recargar(): void {
    const enPantalla = Math.max(this.catalog().length, POR_PAGINA);
    this.consultas.next(Math.min(enPantalla, TOPE_SERVIDOR));
  }

  selectFiltro(key: Filtro): void {
    this.filtro.set(key);
    this.consultas.next(POR_PAGINA);
  }

  onBuscar(event: Event): void {
    this.busqueda.set((event.target as HTMLInputElement).value);
    this.consultas.next(POR_PAGINA);
  }

  /** La siguiente página se añade a la lista; no la sustituye. */
  traerMas(): void {
    if (this.trayendoMas() || !this.quedanMas()) return;

    this.trayendoMas.set(true);
    this.paginaEnCurso = this.exerciseService.buscar(this.criterios(this.catalog().length)).subscribe({
      next: (pagina) => {
        this.catalog.update((previos) => [...previos, ...pagina.items]);
        this.total.set(pagina.total);
        this.trayendoMas.set(false);
      },
      error: () => this.trayendoMas.set(false),
    });
  }

  /* --- Abrir y cerrar la ficha ---------------------------------------------- */

  abrir(tarjeta: Tarjeta): void {
    this.abierta.set(tarjeta);
    this.creando.set(false);
    this.quitandoDelCatalogo.set(false);
    this.guardarError.set(null);
    this.candidatos.set([]);
    this.sinCandidatos.set(false);

    this.formImagen.set(tarjeta.profile?.imageData ?? null);
    this.formImagenUrl.set(tarjeta.profile?.imageUrl ?? null);
    this.formImagenAutor.set(tarjeta.profile?.imageAuthor ?? null);
    this.formImagenLicencia.set(tarjeta.profile?.imageLicense ?? null);
    this.formVideo.set(tarjeta.profile?.videoUrl ?? '');
    this.formDescripcion.set(tarjeta.profile?.description ?? '');
    this.formConsejos.set(tarjeta.profile?.tips ?? '');
    this.formMaterial.set(tarjeta.profile?.equipment ?? '');
    this.formDificultad.set(tarjeta.profile?.difficulty ?? '');

    this.consultaImagen.set(tarjeta.exercise.name);
    this.formNombre.set(tarjeta.exercise.name);
    this.formCategoria.set(tarjeta.exercise.category);
    this.formTipo.set(tarjeta.exercise.type);
    this.formModo.set(tarjeta.exercise.inputType);
  }

  nuevo(): void {
    this.abierta.set(null);
    this.creando.set(true);
    this.quitandoDelCatalogo.set(false);
    this.guardarError.set(null);
    this.candidatos.set([]);
    this.sinCandidatos.set(false);

    this.formImagen.set(null);
    this.formImagenUrl.set(null);
    this.formImagenAutor.set(null);
    this.formImagenLicencia.set(null);
    this.formVideo.set('');
    this.formDescripcion.set('');
    this.formConsejos.set('');
    this.formMaterial.set('');
    this.formDificultad.set('');

    this.consultaImagen.set('');
    this.formNombre.set('');
    this.formCategoria.set('gym');
    this.formTipo.set('empuje');
    this.formModo.set('peso');
  }

  cerrar(): void {
    this.abierta.set(null);
    this.creando.set(false);
  }

  /* --- Imagen ---------------------------------------------------------------- */

  async onImagenElegida(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const fichero = input.files?.[0];
    input.value = '';
    if (!fichero) return;

    try {
      const dataUrl = await this.reducir(fichero);
      this.quitandoDelCatalogo.set(false);
      this.formImagen.set(dataUrl);
      this.formImagenUrl.set(null);
      this.formImagenAutor.set(null);
      this.formImagenLicencia.set(null);
    } catch {
      this.guardarError.set('No se ha podido leer esa imagen.');
    }
  }

  /**
   * Reduce la imagen en el navegador antes de guardarla: una foto de móvil son
   * varios megas y en la base no cabe ni hace falta.
   */
  private reducir(fichero: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onerror = () => reject(new Error('lectura'));
      lector.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('imagen'));
        img.onload = () => {
          const escala = Math.min(1, ANCHO_MAX / img.width);
          const lienzo = document.createElement('canvas');
          lienzo.width = Math.round(img.width * escala);
          lienzo.height = Math.round(img.height * escala);
          const ctx = lienzo.getContext('2d');
          if (!ctx) return reject(new Error('canvas'));
          ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
          resolve(lienzo.toDataURL('image/jpeg', CALIDAD));
        };
        img.src = String(lector.result);
      };
      lector.readAsDataURL(fichero);
    });
  }

  /** Quita primero la tuya; si no tenías y puedes administrar, la del catálogo. */
  quitarImagen(): void {
    const tenia = !!this.formImagen() || !!this.formImagenUrl();

    this.formImagen.set(null);
    this.formImagenUrl.set(null);
    this.formImagenAutor.set(null);
    this.formImagenLicencia.set(null);

    if (!tenia && this.imagenDelCatalogo() && this.puedeEditarAbierto()) this.quitandoDelCatalogo.set(true);
  }

  readonly textoQuitar = computed(() => (this.imagenEsDelCatalogo() ? 'Eliminar imagen' : 'Quitar'));

  readonly puedeQuitarImagen = computed(() => {
    if (this.formImagen() || this.formImagenUrl()) return true;
    return !!this.imagenDelCatalogo() && this.puedeEditarAbierto();
  });

  onConsultaImagen(valor: string): void {
    this.consultaImagen.set(valor);

    const consulta = valor.trim();
    this.buscandoImagen.set(consulta.length >= 2);
    this.sinCandidatos.set(false);
    this.tecleado.next(consulta);
  }

  elegirCandidata(candidata: FreeExerciseImage): void {
    this.quitandoDelCatalogo.set(false);
    this.formImagenUrl.set(candidata.image);
    this.formImagenAutor.set(candidata.author);
    this.formImagenLicencia.set(candidata.license);
    this.formImagen.set(null);
    this.candidatos.set([]);
  }

  /* --- Guardar ---------------------------------------------------------------- */

  guardar(): void {
    if (this.guardando()) return;
    this.guardarError.set(null);

    if (this.creando()) {
      const nombre = this.formNombre().trim();
      if (nombre.length < 2) {
        this.guardarError.set('El nombre necesita al menos dos letras.');
        return;
      }
      this.guardando.set(true);
      this.exerciseService
        .create({
          name: nombre,
          category: this.formCategoria(),
          type: this.formTipo(),
          inputType: this.formModo(),
        })
        .subscribe({
          next: (exercise) => {
            this.recargar();
            this.guardarFicha(exercise.id);
          },
          error: (e) => {
            this.guardando.set(false);
            this.guardarError.set(
              e?.status === 409 ? 'Ya existe un ejercicio con ese nombre.' : 'No se ha podido crear el ejercicio.',
            );
          },
        });
      return;
    }

    const abierta = this.abierta();
    if (!abierta) return;
    this.guardando.set(true);

    if (this.puedeGestionar(abierta.exercise) && (this.catalogoCambiado(abierta.exercise) || this.quitandoDelCatalogo())) {
      this.exerciseService
        .update(abierta.exercise.id, {
          name: this.formNombre().trim(),
          category: this.formCategoria(),
          type: this.formTipo(),
          inputType: this.formModo(),
          ...(this.quitandoDelCatalogo() ? { imageUrl: null, imageAuthor: null, imageLicense: null } : {}),
        })
        .subscribe({
          next: () => {
            this.recargar();
            this.quitandoDelCatalogo.set(false);
            this.guardarFicha(abierta.exercise.id);
          },
          error: (e) => {
            this.guardando.set(false);
            this.guardarError.set(
              e?.status === 409 ? 'Ya existe un ejercicio con ese nombre.' : 'No se ha podido guardar el ejercicio.',
            );
          },
        });
      return;
    }

    this.guardarFicha(abierta.exercise.id);
  }

  private catalogoCambiado(exercise: Exercise): boolean {
    return (
      this.formNombre().trim() !== exercise.name ||
      this.formCategoria() !== exercise.category ||
      this.formTipo() !== exercise.type ||
      this.formModo() !== exercise.inputType
    );
  }

  private guardarFicha(exerciseId: string): void {
    this.exerciseService
      .saveProfile(exerciseId, {
        imageData: this.formImagen(),
        imageUrl: this.formImagenUrl(),
        imageAuthor: this.formImagenAutor(),
        imageLicense: this.formImagenLicencia(),
        videoUrl: this.formVideo().trim() || null,
        description: this.formDescripcion().trim() || null,
        tips: this.formConsejos().trim() || null,
        equipment: this.formMaterial().trim() || null,
        difficulty: this.formDificultad() || null,
      })
      .subscribe({
        next: (profile) => {
          this.profiles.update((lista) => [...lista.filter((p) => p.exerciseId !== exerciseId), profile]);
          this.guardando.set(false);
          this.cerrar();
        },
        error: () => {
          this.guardando.set(false);
          this.guardarError.set('No se ha podido guardar la ficha. Si has subido una imagen, prueba con una más ligera.');
        },
      });
  }

  /* --- Borrar del catálogo ------------------------------------------------------ */

  pedirBorrado(exercise: Exercise, event: Event): void {
    event.stopPropagation();
    this.borrarError.set(null);
    this.borrarTarget.set(exercise);
  }

  cancelarBorrado(): void {
    this.borrarTarget.set(null);
  }

  confirmarBorrado(): void {
    const exercise = this.borrarTarget();
    if (!exercise) return;

    this.exerciseService.delete(exercise.id).subscribe({
      next: () => {
        this.catalog.update((lista) => lista.filter((e) => e.id !== exercise.id));
        this.total.update((n) => Math.max(0, n - 1));
        this.profiles.update((lista) => lista.filter((p) => p.exerciseId !== exercise.id));
        this.borrarTarget.set(null);
      },
      error: (e) => {
        const enEntrenos = e?.error?.enEntrenos ?? 0;
        const enRutinas = e?.error?.enRutinas ?? 0;
        this.borrarTarget.set(null);
        this.borrarError.set(
          e?.status === 409
            ? `No se puede borrar: está en ${enEntrenos} ${enEntrenos === 1 ? 'entreno' : 'entrenos'} y ${enRutinas} ${enRutinas === 1 ? 'rutina' : 'rutinas'}. Borrar el ejercicio dejaría ese historial sin referencia.`
            : 'No se ha podido borrar el ejercicio.',
        );
      },
    });
  }
}

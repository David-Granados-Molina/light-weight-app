import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { Sexo } from '../../../core/models/auth.model';
import { ETIQUETA } from './musculos';
import { VISTAS_MUJER } from './siluetas-mujer';
import { Region, Vista, VISTAS_HOMBRE } from './siluetas';

/**
 * Qué cuerpo se dibuja. Sin sexo indicado va el de hombre: es el que había
 * antes de que existiera el campo, así que quien no contesta no ve cambiar
 * nada.
 */
const CUERPO: Record<Sexo, readonly Vista[]> = {
  no_indicado: VISTAS_HOMBRE,
  hombre: VISTAS_HOMBRE,
  mujer: VISTAS_MUJER,
};

type Estado = 'trabajado' | 'pendiente' | 'inerte';

interface FormaPintada {
  readonly d: string;
  readonly estado: Estado;
}

interface VistaPintada {
  readonly id: string;
  readonly viewBox: string;
  readonly rotulo: string;
  readonly formas: readonly FormaPintada[];
}

/**
 * La silueta: de frente y de espalda, con los músculos encendidos.
 *
 * Dos encendidos y no uno: lo que ya se ha trabajado va en verde vivo y lo que
 * queda por hacer en verde apagado. La diferencia es la que convierte el dibujo
 * en algo que se mira a mitad de entreno —cuánto llevo, cuánto falta— y no en
 * una ficha de anatomía que ya se sabe de memoria al tercer día.
 */
@Component({
  selector: 'app-mapa-muscular',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mapa-muscular.html',
  styleUrl: './mapa-muscular.css',
})
export class MapaMuscular {
  /** Lo ya hecho: verde vivo. */
  readonly trabajados = input<readonly Region[]>([]);
  /** Lo que falta por hacer: verde apagado. */
  readonly pendientes = input<readonly Region[]>([]);
  /**
   * La versión en miniatura: sin rótulos ni descripción.
   *
   * En miniatura la silueta es un botón de 40 px y lo que cuenta es la mancha
   * de color; los rótulos "Frente" y "Espalda" ahí no se leerían, y la
   * descripción la dice el `aria-label` de quien la envuelve.
   */
  readonly compacto = input(false, { transform: booleanAttribute });

  /** Qué silueta se dibuja. */
  readonly sexo = input<Sexo>('no_indicado');

  readonly vistas = computed<VistaPintada[]>(() => {
    const vivos = new Set(this.trabajados());
    const apagados = new Set(this.pendientes());
    const estadoDe = (region: Region | null): Estado =>
      region && vivos.has(region)
        ? 'trabajado'
        : region && apagados.has(region)
          ? 'pendiente'
          : 'inerte';

    return CUERPO[this.sexo()].map((vista) => ({
      id: vista.id,
      viewBox: vista.viewBox,
      rotulo: vista.id === 'frente' ? 'Frente' : 'Espalda',
      formas: vista.formas.map((forma) => ({ d: forma.d, estado: estadoDe(forma.region) })),
    }));
  });

  readonly descripcion = computed(() => {
    const hechos = this.etiquetas(this.trabajados());
    const vivos = new Set(this.trabajados());
    const faltan = this.etiquetas(this.pendientes().filter((r) => !vivos.has(r)));
    if (!hechos.length && !faltan.length) {
      return 'Silueta humana de frente y de espalda, sin músculos resaltados.';
    }

    const partes = ['Silueta humana de frente y de espalda.'];
    if (hechos.length) partes.push(`Ya trabajado: ${hechos.join(', ')}.`);
    if (faltan.length) partes.push(`Por hacer: ${faltan.join(', ')}.`);
    return partes.join(' ');
  });

  private etiquetas(regiones: readonly Region[]): string[] {
    return [...new Set(regiones)]
      .map((region) => ETIQUETA[region].toLowerCase())
      .sort((a, b) => a.localeCompare(b, 'es'));
  }
}

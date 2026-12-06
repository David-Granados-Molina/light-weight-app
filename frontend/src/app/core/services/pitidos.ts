import { Injectable } from '@angular/core';

/** El tono de los últimos segundos y el del final, en hercios. */
const TONO_CUENTA = 660;
const TONO_FINAL = 988;

/** Lo que dura cada aviso y lo alto que suena, de 0 a 1. */
const CUENTA = { segundos: 0.09, volumen: 0.12 };
const FINAL = { segundos: 0.4, volumen: 0.28 };

/** Cuánto tardan el ataque y la caída de cada tono. */
const RAMPA = 0.015;

/**
 * Los avisos del descanso.
 *
 * Sintetizados y no cargados de un fichero: dos tonos de medio segundo no
 * justifican un mp3 que haya que descargar, cachear y mantener, y así el aviso
 * suena igual la primera vez que se entra con el móvil sin cobertura.
 *
 * El navegador no deja sonar nada antes de que el usuario toque la pantalla, de
 * modo que el contexto no se crea al cargar: se despierta desde `preparar()`,
 * que la sesión llama al marcar una serie, que es el gesto que arranca el
 * descanso. Si no se llegó a llamar, los pitidos no suenan y no pasa nada más:
 * el aviso de lectores de pantalla y la vibración siguen su camino.
 */
@Injectable({ providedIn: 'root' })
export class Pitidos {
  private contexto: AudioContext | null = null;

  /** Hay que llamarlo desde un gesto del usuario, o el contexto nace mudo. */
  preparar(): void {
    const Constructor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Constructor) return;

    this.contexto ??= new Constructor();
    // Vuelve a suspenderse solo cuando la pestaña pasa mucho rato de fondo, que
    // es justo lo que hace un móvil en el bolsillo entre serie y serie.
    if (this.contexto.state === 'suspended') void this.contexto.resume();
  }

  /** Suave: marca que quedan segundos, no interrumpe. */
  cuentaAtras(): void {
    this.sonar(TONO_CUENTA, CUENTA.segundos, CUENTA.volumen);
  }

  /** Más agudo y más largo, para que se distinga sin mirar el móvil. */
  final(): void {
    this.sonar(TONO_FINAL, FINAL.segundos, FINAL.volumen);
  }

  private sonar(hercios: number, segundos: number, volumen: number): void {
    const contexto = this.contexto;
    if (!contexto || contexto.state !== 'running') return;

    const oscilador = contexto.createOscillator();
    const ganancia = contexto.createGain();
    oscilador.type = 'sine';
    oscilador.frequency.value = hercios;

    // Con rampas, no a seco: un seno que empieza y acaba de golpe chasquea, y
    // en un gimnasio el chasquido se confunde con cualquier otro ruido.
    const ahora = contexto.currentTime;
    ganancia.gain.setValueAtTime(0.0001, ahora);
    ganancia.gain.linearRampToValueAtTime(volumen, ahora + RAMPA);
    ganancia.gain.setValueAtTime(volumen, ahora + segundos - RAMPA);
    ganancia.gain.linearRampToValueAtTime(0.0001, ahora + segundos);

    oscilador.connect(ganancia).connect(contexto.destination);
    oscilador.start(ahora);
    oscilador.stop(ahora + segundos);
  }
}

"""
Genera `src/app/shared/components/mapa-muscular/siluetas.ts` desde MuscleMap.

MuscleMap (https://github.com/melihcolpan/MuscleMap, MIT) publica los trazados
como codigo Swift, no como .svg. Este script los pasa al formato que entiende
el navegador y traduce sus nombres a las regiones de la app.

    python tools/siluetas.py <carpeta-con-los-.swift> > src/.../siluetas.ts

La carpeta es `Sources/MuscleMap/Data` de ese repositorio.
"""

import collections
import re
import sys

# Que region enciende cada nombre de MuscleMap. `None` es contorno: se dibuja
# pero no se enciende nunca. Lo que no esta aqui se descarta, porque son
# subregiones (pecho alto, cuadriceps interno) y los ejercicios guardan el
# musculo entero: sombrear media fibra fingiria una precision que el dato no
# tiene.
REGION = {
    'abs': 'abdominales', 'upperAbs': 'abdominales', 'lowerAbs': 'abdominales',
    'adductors': 'aductores',
    'biceps': 'biceps',
    'calves': 'gemelos',
    'chest': 'pectorales',
    'deltoids': 'hombros', 'rearDeltoid': 'hombros',
    'forearm': 'antebrazos',
    'gluteal': 'gluteos',
    'hamstring': 'isquiotibiales',
    'lowerBack': 'lumbares',
    'obliques': 'oblicuos',
    'quadriceps': 'cuadriceps', 'innerQuad': 'cuadriceps', 'outerQuad': 'cuadriceps',
    'rhomboids': 'romboides',
    'rotatorCuff': 'manguito',
    'serratus': 'serratos',
    'tibialis': 'tibial',
    'trapezius': 'trapecios',
    'triceps': 'triceps',
    'upperBack': 'espalda-alta',
    'ankles': None, 'feet': None, 'hair': None, 'hands': None,
    'head': None, 'knees': None, 'neck': None,
}

# El frente y la espalda comparten un unico lienzo: la espalda esta dibujada a
# la derecha del frente, y cada vista se encuadra sobre su mitad.
#
# Cada cuerpo tiene su propia escala en el original: la mujer sale mas alta y
# colocada de otra forma, asi que no vale un encuadre comun. Estos salen de
# medir el cuerpo con getBBox en el navegador y ajustar el marco para que los
# dos ocupen igual el suyo y compartan proporcion, que es lo que espera el
# hueco donde se dibujan.
ENCUADRE = {
    'Male': {'frente': '0 95 727 1280', 'espalda': '718 95 727 1280'},
    'Female': {'frente': '-97 -1 835 1469', 'espalda': '725 -1 835 1469'},
}

# Solo en el frente: ahi son subregiones del trapecio y del pecho, y en la
# espalda el original ya no las dibuja.
DESCARTADAS_DELANTE = {'frontDeltoid', 'hipFlexors', 'lowerChest', 'upperChest'}


def formas(ruta, descartadas):
    swift = open(ruta, encoding='utf-8').read()
    bloques = re.findall(r'BodyPartPathData\(\s*slug:\s*\.(\w+),(.*?)\n\s{8}\)', swift, re.S)

    # Un mismo trazado aparece bajo varios nombres. Cuando los dos caen en la
    # misma region (el recto del abdomen sale entero y otra vez partido en alto
    # y bajo) hay que dejar uno: dibujarlo dos veces apila transparencias y el
    # musculo sale mas oscuro que sus vecinos. Si caen en regiones distintas
    # (los serratos van tambien dentro de los oblicuos) se queda en las dos,
    # porque cada una se enciende por su cuenta.
    salida = []
    vistos = set()
    for slug, cuerpo in bloques:
        if slug in descartadas or slug not in REGION:
            continue
        for d in re.findall(r'"([^"]+)"', cuerpo):
            par = (REGION[slug], d)
            if par in vistos:
                continue
            vistos.add(par)
            salida.append(par)
    return salida


def vista(nombre, sexo, ruta, descartadas):
    lineas = [f"  {{\n    id: '{nombre}',\n    viewBox: '{ENCUADRE[sexo][nombre]}',\n    formas: ["]
    for region, d in formas(ruta, descartadas):
        etiqueta = 'null' if region is None else f"'{region}'"
        lineas.append(f"      {{ region: {etiqueta}, d: '{d}' }},")
    lineas.append('    ],\n  },')
    return '\n'.join(lineas)


def main(carpeta, sexo):
    delante = vista('frente', sexo, f'{carpeta}/{sexo}FrontPaths.swift', DESCARTADAS_DELANTE)
    detras = vista('espalda', sexo, f'{carpeta}/{sexo}BackPaths.swift', set())

    regiones = sorted({r for r, _ in formas(f'{carpeta}/{sexo}FrontPaths.swift', DESCARTADAS_DELANTE)
                       + formas(f'{carpeta}/{sexo}BackPaths.swift', set()) if r})
    print(f'REGIONES: {regiones}', file=sys.stderr)
    print(f'{delante}\n{detras}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])

# Deriva · David flotando

David en mármol, de cuerpo completo, flotando en un bucle continuo mientras la cabeza y la mirada siguen al puntero. Hecho con Three.js WebGPU, JavaScript y Vite.

![David flotando, de cuerpo completo](checks/flotando/loop-0.png)

| Mira a la izquierda | Mira a la derecha |
| --- | --- |
| ![David mirando a la izquierda](checks/flotando/left.png) | ![David mirando a la derecha](checks/flotando/right.png) |

## Abrir

Publicado en **https://lab.thefrost.xyz/deriva/**. El build usa la base `/deriva/`; en desarrollo la página sigue en `/`.

Requiere Node 24 y Chrome con WebGPU.

```sh
git clone https://github.com/TheFrost/deriva-webgpu.git
cd deriva-webgpu
npm ci
npm run dev
```

Abre `http://127.0.0.1:5193/` y mueve el mouse. Al salir de la ventana, David vuelve a mirar al frente.

| Parámetro | Efecto |
| --- | --- |
| `?busto` | Encuadra la cabeza |
| `?beauty` | Gira la cámara a tres cuartos |
| `?debug` | Muestra el backend y el botón «Solo ojos» |

En táctil flota sin seguir al dedo. Con `prefers-reduced-motion: reduce` se detienen el bucle y el seguimiento.

## Cómo funciona

- **Entrada.** El fondo sube desde negro en 1 s. «DERIVA» se enfoca letra por letra, de izquierda a derecha, se queda sola 2 s y David avanza desde atrás hasta quedar delante de ella. Los tiempos y la distancia son `LETTER_IN`, `STAGGER`, `HOLD`, `FIGURE_IN` y `DEPTH` en `src/main.js`; el desenfoque es `BLUR` en `src/stage.js`. `?verify` omite la entrada y `?verify&intro` la conserva.
- **Palabra.** `src/word.js` coloca las letras en la escena, 1,25 m detrás de David, a partir de un atlas MSDF. Usa Inter ExtraLight (licencia OFL). `node scripts/word.mjs` regenera el atlas; ahí se cambian el texto, el peso y el espaciado.
- **Mouse sobre la palabra.** Las letras se desenfocan solo alrededor del puntero y recuperan el foco al alejarse. Solo en escritorio. El texto se dibuja una sola vez en texturas, nítido y en tres grados de desenfoque, y el plano mezcla entre ellas. `RADIUS`, `BLUR`, `FOLLOW` y `TRAIL` en `src/word.js`.
- **Modelo.** `public/david.glb` tiene 6 mallas, 465 115 triángulos, 34 huesos y un clip de 10 s. Pesa 3,7 MB con Meshopt.
- **Flotación.** `src/float.js` reproduce el clip. La pose flotante es la pose de enlace del rig.
- **Mirada.** `src/gaze.js` suma el giro sobre la pose animada: pecho 9 %, cuello 23 % y cabeza 46 %. Los ojos cubren el resto, hasta 21°.
- **Mármol.** `src/stone.js` genera las vetas sin texturas y añade una brisa leve en el paño.
- **Ambiente.** `src/air.js` dibuja el polvo y una sombra en el suelo que cambia con la altura. `src/light.js` contiene las luces.
- **Música.** `src/music.js` la sintetiza en vivo con Web Audio, sin archivos: un bajo que se desliza bajo acordes casi quietos, una pregunta de cuatro notas que no se resuelve, golpes graves y aire. Las duraciones y pausas son aleatorias. Los volúmenes están en `LEVEL`; cuánto se inclina cada capa hacia el mouse, en `LEAN` y `FOLLOW`.
- **Sonido y botón.** `src/sound.js` la arranca con el primer clic o toque en cualquier parte, porque el navegador no permite sonar antes. Un aviso en la esquina inferior izquierda lo pide y desaparece con esa primera interacción. La onda de la esquina superior derecha la silencia y la reactiva. Al ocultar la pestaña se detiene.

Los ajustes de pose, bucle, paño y mirada están en [FLOTANDO.md](FLOTANDO.md).

## Comprobar

| Comando | Resultado |
| --- | --- |
| `npm run build` | Valida el modelo, el bucle y la unión del cuello, y genera `dist` |
| `npm run check` | Con `npm run dev` abierto, prueba la escena en Chrome y guarda capturas y [mediciones](checks/flotando/report.json) |
| `npm run check:dist` | Prueba la versión compilada en `http://127.0.0.1:4193/deriva/` y guarda sus [mediciones](checks/flotando/preview/report.json) |
| `node scripts/sound.mjs` | Con `npm run dev` abierto, mide volumen, graves y dirección de la música y prueba el botón. Con una ruta `.wav` guarda dos minutos |
| `node scripts/gpu.mjs` | Mide el tiempo de cuadro |
| `node scripts/teaser.mjs` | Graba el teaser para redes en 16:9, 4:5 y 9:16, con música y en loop, y lo guarda en `teaser/`. Requiere ffmpeg |

Las pruebas buscan Google Chrome en su ubicación habitual de macOS. Usa la variable `CHROME` para indicar otro ejecutable.

## Regenerar el modelo

Solo hace falta para cambiar la escultura o la animación. Requiere Blender 5.3 y el archivo fuente `David_Rig_04.blend`, que no está en el repositorio.

```sh
export BLENDER=/ruta/a/blender
export RIG_DIR=/carpeta/con/el/blend
bash scripts/sculpt.sh && npm run export
```

`sculpt.sh` lee el original sin modificarlo y escribe `_claude_David_Rig_05.blend` en la misma carpeta. También puedes definir estas variables en `scripts/paths.local`, que git ignora.

## Límites

- Sin probar en Safari ni en teléfonos físicos. El modo táctil solo se comprobó emulado en Chrome.
- Con el puntero en el borde inferior, los ojos se quedan hasta unos 10° cortos por el tope de giro.

## Historial

El proyecto empezó como un busto. Estos documentos describen esa etapa, no la versión actual:

- [AUDITORIA.md](AUDITORIA.md): errores corregidos y cambios de escultura.
- [DIAGNOSTICO.md](DIAGNOSTICO.md): origen de las zonas negras.
- [INTEGRACION.md](INTEGRACION.md): acuerdos para pasar del busto al cuerpo completo.
- `baseline/`: código, modelo y capturas originales.

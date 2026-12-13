# Deriva · David flotando

El torso de David en mármol, flotando en un bucle continuo mientras la cabeza y la mirada te siguen a través de la cámara web. Sin cámara, siguen al puntero. Hecho con Three.js WebGPU, TensorFlow.js, JavaScript y Vite.

![David flotando, de cuerpo completo](checks/flotando/loop-0.png)

| Mira a la izquierda | Mira a la derecha |
| --- | --- |
| ![David mirando a la izquierda](checks/flotando/left.png) | ![David mirando a la derecha](checks/flotando/right.png) |

## Abrir

Requiere Node 24 y Chrome con WebGPU.

```sh
git clone https://github.com/TheFrost/deriva-webgpu.git
cd deriva-webgpu
npm ci
npm run dev
```

Abre `http://127.0.0.1:5193/` y acepta el permiso de la cámara cuando David termine de entrar. Muévete frente a ella y te seguirá con la mirada. Si no das permiso, mueve el mouse. Si no hay a quién seguir, mira al frente.

| Parámetro | Efecto |
| --- | --- |
| `?cuerpo` | Muestra el cuerpo completo con la palabra «DERIVA» detrás |
| `?beauty` | Gira la cámara a tres cuartos |
| `?debug` | Muestra la imagen de la cámara, los cuadros por segundo, dónde está la persona y el botón «Solo ojos» |
| `?instalacion` | Modo para una pantalla sin operador. Ver [Instalación](#instalación) |
| `?altura=1.2` | Metros que hay entre la cámara y los ojos de David, si la cámara está debajo |
| `?camara=logitech` | Usa la cámara cuyo nombre contiene ese texto |
| `?intensidad=0.3` | Cuánto se desvía la mirada hacia la persona: 0.1 casi nada, 1 el ángulo real |

En táctil no sigue al dedo, solo a la cámara. Con `prefers-reduced-motion: reduce` se detienen el bucle y el seguimiento, y no se pide la cámara.

## Instalación

Para una pantalla 4K con la cámara debajo y gente que pasa por delante.

1. En el equipo de la sala: `npm ci`, `npm run build` y `npm run preview`. Queda en `http://127.0.0.1:4193/`.
2. Mide en la pantalla los metros entre la cámara y los ojos de David. Ese es el valor de `altura`.
3. Cierra Chrome y ábrelo así, para que no pida permiso de cámara ni un clic para la música. En macOS:

   ```sh
   open -a "Google Chrome" --args --kiosk --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required "http://127.0.0.1:4193/?instalacion&altura=1.2"
   ```

   En Windows, las mismas opciones van después de `chrome.exe`.
4. Apunta la cámara con `&debug` en la dirección: deben verse las caras de quienes pasan, también las de los niños.
5. Pulsa **C** y ponte donde estará el público, mirando a David a los ojos. A los cinco segundos esa posición queda como «de frente» y se guarda en ese navegador. Repítelo si mueves la cámara.
6. Si la mirada se siente poca o demasiada, cambia `intensidad`. Quita `debug` al terminar.

En este modo se ocultan el cursor y el botón de sonido, la pantalla no se duerme, la cámara se vuelve a conectar sola si falla y la página se recarga si se reinicia la tarjeta gráfica. La resolución empieza en 4K y baja sola hasta que el movimiento es fluido: un Apple M1 se queda en unos 3264 × 1836.

La cámara necesita ver las caras con luz: una sala a oscuras y la pantalla a contraluz reducen el alcance. Desactiva «reducir movimiento» en el sistema, porque detiene el seguimiento.

## Cómo funciona

- **Entrada.** El fondo sube desde negro en 1 s y David avanza desde atrás. Con `?cuerpo`, antes «DERIVA» se enfoca letra por letra, de izquierda a derecha, se queda sola 2 s y David avanza desde atrás hasta quedar delante de ella. Los tiempos y la distancia son `LETTER_IN`, `STAGGER`, `HOLD`, `FIGURE_IN` y `DEPTH` en `src/main.js`; el desenfoque es `BLUR` en `src/stage.js`. `?verify` omite la entrada y `?verify&intro` la conserva.
- **Palabra.** `src/word.js` coloca las letras en la escena, 1,25 m detrás de David, a partir de un atlas MSDF. Usa Inter ExtraLight (licencia OFL). `node scripts/word.mjs` regenera el atlas; ahí se cambian el texto, el peso y el espaciado.
- **Mouse sobre la palabra.** Las letras se desenfocan solo alrededor del puntero y recuperan el foco al alejarse. Solo en escritorio. El texto se dibuja una sola vez en texturas, nítido y en tres grados de desenfoque, y el plano mezcla entre ellas. `RADIUS`, `BLUR`, `FOLLOW` y `TRAIL` en `src/word.js`.
- **Modelo.** `public/david.glb` tiene 6 mallas, 465 115 triángulos, 34 huesos y un clip de 10 s. Pesa 3,7 MB con Meshopt.
- **Flotación.** `src/float.js` reproduce el clip. La pose flotante es la pose de enlace del rig.
- **Mirada.** `src/gaze.js` suma el giro sobre la pose animada: pecho 9 %, cuello 23 % y cabeza 46 %. Los ojos cubren el resto, hasta 21°.
- **Cámara web.** `src/viewer.js` pide la cámara y `src/viewer.worker.js` busca caras con BlazeFace (TensorFlow.js) en un hilo aparte y en el procesador, para dejar la tarjeta gráfica al mármol. Revisa cuatro recortes por cuadro: uno acompaña a la persona y los otros buscan a más gente. Sigue a la más cercana y solo cambia si otra se acerca bastante más. El modelo está en `public/blazeface` (470 KB) y las imágenes no salen del navegador.
- **Mirar a una persona.** En una pantalla plana, quien mira al frente parece mirarte desde cualquier lugar. Por eso David solo recorre el 30 % del ángulo real (`STARE` en `src/gaze.js`) y lo hace casi todo con los ojos: la cabeza, el cuello y el pecho ponen el 18 %. Con el mouse gira como antes.
- **Mármol.** `src/stone.js` genera las vetas sin texturas y añade una brisa leve en el paño.
- **Ambiente.** `src/air.js` dibuja el polvo y una sombra en el suelo que cambia con la altura. `src/light.js` contiene las luces.
- **Música.** `src/music.js` la sintetiza en vivo con Web Audio, sin archivos: un bajo que se desliza bajo acordes casi quietos, una pregunta de cuatro notas que no se resuelve, golpes graves y aire. Las duraciones y pausas son aleatorias. Los volúmenes están en `LEVEL`; cuánto se inclina cada capa hacia el mouse, en `LEAN` y `FOLLOW`.
- **Sonido y botón.** `src/sound.js` la arranca con el primer clic o toque en cualquier parte, porque el navegador no permite sonar antes. La onda de la esquina superior derecha la silencia y la reactiva. Al ocultar la pestaña se detiene.

Los ajustes de pose, bucle, paño y mirada están en [FLOTANDO.md](FLOTANDO.md).

## Comprobar

| Comando | Resultado |
| --- | --- |
| `npm run build` | Valida el modelo, el bucle y la unión del cuello, y genera `dist` |
| `npm run check` | Con `npm run dev` abierto, prueba la escena en Chrome y guarda capturas y [mediciones](checks/flotando/report.json) |
| `npm run check:viewer` | Con `npm run dev` abierto, prueba el torso con mouse y, con una cámara web simulada, la mirada, la calibración y el modo de instalación |
| `npm run check:dist` | Prueba la versión compilada en el puerto 4193 y guarda sus [mediciones](checks/flotando/preview/report.json) |
| `node scripts/sound.mjs` | Con `npm run dev` abierto, mide volumen, graves y dirección de la música y prueba el botón. Con una ruta `.wav` guarda dos minutos |
| `node scripts/gpu.mjs` | Mide el tiempo de cuadro |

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

- La cara se detecta hasta unos 4 m de la cámara, medido con imágenes simuladas y buena luz. La cámara solo funciona en `localhost` o con https.
- Sin probar en Safari ni en teléfonos físicos. El modo táctil solo se comprobó emulado en Chrome.
- Con el puntero en el borde inferior, los ojos se quedan hasta unos 10° cortos por el tope de giro.

## Historial

El proyecto empezó como un busto. Estos documentos describen esa etapa, no la versión actual:

- [AUDITORIA.md](AUDITORIA.md): errores corregidos y cambios de escultura.
- [DIAGNOSTICO.md](DIAGNOSTICO.md): origen de las zonas negras.
- [INTEGRACION.md](INTEGRACION.md): acuerdos para pasar del busto al cuerpo completo.
- `baseline/`: código, modelo y capturas originales.

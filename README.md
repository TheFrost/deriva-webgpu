> Esta copia es la versión de cuerpo completo: ver FLOTANDO.md. Lo que sigue describe el busto.

# Deriva · David

> Copia de trabajo. Los cambios están en [AUDITORIA.md](AUDITORIA.md). Las secciones Escultura y Mirada, DIAGNOSTICO.md e INTEGRACION.md describen la versión anterior.

Estudio local de mirada con Vite, JavaScript y Three.js WebGPU. El modelo se sirve desde el propio proyecto. La cámara está fija y las luces separan la silueta del fondo.

[Antes y después](http://127.0.0.1:5183/checks/share/index.html) · [Tres cuartos](http://127.0.0.1:5183/?beauty) · [Diagnóstico](DIAGNOSTICO.md) · [Contrato de integración](INTEGRACION.md)

La carpeta checks/share y el archivo checks/Deriva-comparativa.zip incluyen las tres capturas y un comparador HTML que funciona sin conexión. La copia original está en baseline/original.tgz.

![David en reposo](checks/david.png)

## Abrir

En la Mac ya están instaladas las dependencias locales. En una copia nueva con Node 24 se puede usar `npm ci`.

```sh
cd /Volumes/Workspace/Lab/_claude_deriva-webgpu
npm run dev
```

Abre [la escena](http://127.0.0.1:5183/) en Chrome. Mueve el mouse desde el centro hacia cada borde. Al salir de la ventana vuelve al centro. [La vista de diagnóstico](http://127.0.0.1:5183/?debug) indica el backend y permite alternar «Solo ojos». En táctil y con `prefers-reduced-motion: reduce` la figura queda en reposo.

## Comprobar

| Comando | Resultado |
| --- | --- |
| `npm run build` | Valida GLB con GLTFLoader y genera dist. |
| `npm run check` | Requiere el servidor en 5183. Prueba Chrome en modo headless y guarda capturas y [mediciones](checks/report.json). |
| `npm run check:dist` | Tras el build, abre temporalmente la versión compilada en 127.0.0.1:4183 y la cierra. Guarda [mediciones](checks/preview/report.json) y capturas en checks/preview. |
| `npm run export` | Regenera public/david.glb en Blender headless y comprueba sus pesos, jerarquía y posiciones. |

El navegador de prueba es Google Chrome en /Applications. La variable CHROME permite seleccionar otro ejecutable. La prueba exige WebGPU y comprueba el dispositivo de renderer.backend después de inicializar Three. Si el navegador cambia a WebGL 2, la vista de diagnóstico lo indica y la prueba de WebGPU falla.

## Escultura

Se evaluó el fotograma 1 de `/Volumes/Workspace/Blender/Human/Night_Pilot_2026-12-11/David_Rig_04.blend`. El script usa Blender 5.3 sin interfaz ni guardado del archivo fuente. Las variables BLENDER y SOURCE permiten especificar otras rutas. Se consultaron los ejes y las restricciones de copia de rotación del fotograma 180 de `Motion_Studies_02/David_Mirada_y_Locomocion.blend` como referencia.

Se conservan los ajustes activos de forma y la transformación de cada pieza. El torso se recorta por debajo de 1,22 m, fuera del encuadre, sin tapa inferior. Se protege el solapamiento del cuello y se conservan los ojos completos. La cabeza tiene todo su peso en Head y cada ojo a su hueso. El pelo mantiene su parentesco rígido con Head. Las cinco piezas suman 243 921 triángulos, 14 huesos y cero clips. Meshoptimizer de Blender y el decodificador incluido en Three reducen la descarga del GLB a 3 634 336 bytes con precisión de 22 bits.

El mármol usa ruido 3D en las posiciones anteriores al skinning, variación de rugosidad y oclusión horneada por vértice. La pupila conserva la cavidad tallada y se oscurece localmente. El sombreado y la respuesta del rig son interpretaciones web.

## Mirada y medición

Los ejes de cámara se expresan en el espacio local neutro de cada hueso. En cada actualización se compone el giro sobre el cuaternión base. El amortiguamiento exponencial usa el tiempo transcurrido. Los límites locales horizontales y verticales son 14° y 8° en ojos, 4,6° y 2,6° en cabeza y 2,4° y 1,5° en cuello. Se detiene el dibujo al estabilizarse la pose.

El protocolo usa un área de 1280 × 900. Comprueba avance relativo, ambas miradas y direcciones de cabeza y cuello, retorno al centro, giro aislado de ojos, movimiento reducido y un toque emulado en 390 × 844. El atributo returnDifference del informe mide la diferencia RGB absoluta media entre centro y retorno en la escala 0–255.

[Centro](checks/center.png) · [Izquierda](checks/left.png) · [Derecha](checks/right.png) · [Arriba](checks/up.png) · [Abajo](checks/down.png) · [Retorno](checks/return.png) · [Táctil emulado](checks/touch.png)

Se comprobó Chrome 159.0.8154.59 con WebGPU sobre Apple metal-3, sin adaptador de respaldo. El navegador no expuso el modelo exacto del chip. La emulación táctil comprueba el comportamiento de entrada y encuadre. El rendimiento en un teléfono físico y Safari sigue sin medir. Vite avisa del tamaño del módulo principal de Three y la escena, unos 925 kB minificados y 251 kB con gzip.

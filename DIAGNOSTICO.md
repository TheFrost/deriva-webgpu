# Deriva · Qué producía las zonas negras

[Comparar las dos tomas](checks/share/index.html) · [Antes](checks/share/01-antes.png) · [Después](checks/share/02-despues.png) · [Tres cuartos](checks/share/03-tres-cuartos.png)

## Prueba controlada

Chrome 159.0.8154.59 headless, Three.js WebGPURenderer, dispositivo Apple metal-3, isFallbackAdapter false. Misma pose, posición, cámara y área de 1280 × 900. Contamos píxeles cuya luminancia aproximada en sRGB fue inferior a 40 sobre 255 en rectángulos fijos. Es una medida de comparación que incluye sombras legítimas. El diagnóstico usa la geometría, el ángulo de iluminación y el material por separado.

| Ensayo | Ojos | Nariz | Mandíbula |
| --- | ---: | ---: | ---: |
| [Original](checks/isolation/marble.png) | 474 | 537 | 389 |
| [Mate con la oclusión original](checks/isolation/clay.png) | 469 | 486 | 296 |
| [Mate uniforme sin oclusión](checks/isolation/uniform.png) | 72 | 303 | 295 |
| [Solo invertir la luz principal](checks/isolation/light.png) | 1081 | 879 | 1131 |
| [Desactivar el mapa de sombra](checks/isolation/shadow.png) | 474 | 537 | 389 |
| [Cambiar normalBias de 0,6 a 2 mm](checks/isolation/bias.png) | 474 | 537 | 389 |
| [Solo retirar la oclusión del mármol original](checks/isolation/ao.png) | 77 | 381 | 386 |
| [Solo elevar la precisión del GLB](checks/precision/marble.png) | 494 | 540 | 333 |
| [GLB preciso y material nuevo con la luz anterior](checks/final/originalLight.png) | 181 | 429 | 300 |
| [Resultado con iluminación nueva](checks/final/marble.png) | 9 | 0 | 0 |

En [color plano sin iluminación](checks/isolation/flat.png) las tres regiones son uniformes. La [visibilidad horneada](checks/isolation/baked.png) concentra su sombra en los ojos. Antes se multiplicaba directamente por el albedo. Ahora regula la luz indirecta, y una atenuación acotada conserva el relieve dentro de las cavidades. La nariz y la mandíbula siguen oscuras al retirar la oclusión. Cambian de forma marcada con la dirección de la luz. Se distribuyó la luz principal y se añadió rebote bajo, manteniendo el contorno frío. En el rostro frontal final el percentil 99 es 214 y ningún canal alcanzó 254 en la región facial. Cambiar el sesgo dio una captura idéntica a la base y desactivar sombras no alteró los recuentos. No se pudo atribuir el problema principal al mapa de sombras.

## Geometría

El filtro exponencial de Meshopt en Blender 5.3 usaba 12 bits para la posición con exponente común XYZ. Con Y cerca de 1,73 m se perdían detalles submilimétricos. En el GLB decodificado había 26 449 triángulos colapsados en la cabeza, 2495 entre ambos ojos, 1326 en el pelo y 5 en el torso. Con 22 bits hay cero sobre los mismos 243 921 triángulos. Se corrigió el escalonado de contornos y reflejos. La prueba intermedia muestra que esa mejora por sí sola no elimina los negros.

En la copia precisa no se detectaron caras coincidentes ni autointersecciones en cabeza y ojos. El borde abierto de la cabeza se sitúa a 1,56 m, junto al solape con el torso y por debajo de la mandíbula. Los ojos están cerrados como mallas. Conservamos los contactos detectados entre párpados y ojos, pelo y cabeza y entre ambas piezas del cuello. El corte inferior del torso permanece fuera de plano. El pelo tiene 132 aristas de borde y 36 triángulos cuya normal geométrica se opone al promedio de sus normales de vértice. No se soldaron ni reconstruyeron los rizos. Tampoco se ha validado la escultura desde todos los ángulos.

[Topología original](checks/isolation/topology.json) · [Topología final](checks/final/topology.json). El ensayo usa posiciones decodificadas con GLTFLoader, agrupa posiciones a siete decimales para contar bordes y comprueba cruces con BVHTree en Blender. Los recuentos de intersección son pares de triángulos en reposo, no defectos visibles individuales.

## Rendimiento y estabilidad

| Medición | Inicial | Final |
| --- | ---: | ---: |
| GLB en bytes | 2 734 320 | 3 634 336 |
| Triángulos | 243 921 | 243 921 |
| Mediana del intervalo de cuadro | 16,7 ms | 16,7 ms |
| Percentil 95 | 16,7 ms | 16,8 ms |

Son 100 intervalos de requestAnimationFrame tras 12 de calentamiento con movimiento, una muestra de cadencia limitada por el refresco. No mide tiempo puro de GPU ni capacidad máxima. El atributo de reposo añade unos 16 bytes por vértice en memoria. El render deja de pedir cuadros al estabilizarse. La prueba de reposo comprueba que todas las coordenadas de la piedra permanezcan idénticas mientras las cinco mallas se mueven. Se revisaron visualmente las cuatro direcciones con la misma cámara. Chrome en la Mac pasó desarrollo y producción, ojos aislados, retorno, reducción de movimiento y entrada táctil emulada. Safari y móvil físico quedan pendientes.

## Reproducir

Desde el directorio del proyecto, con los puertos temporales libres, ejecutar de uno en uno.

```sh
node scripts/isolate.mjs
node scripts/isolate.mjs --precision
node scripts/isolate.mjs --after
node scripts/topology.mjs
/Volumes/Workspace/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -noaudio -t 4 --disable-autoexec --python-exit-code 1 -P scripts/topology.py -- checks/final/topology.json
```

El primer ensayo usa la copia de baseline, el segundo cambia únicamente su GLB en memoria y el tercero usa el proyecto vigente. Para estudiar la versión antigua usa como argumento de topology.mjs baseline/public/david.glb y escribe el informe en checks/isolation/topology.json. Los datos están en [original](checks/isolation/metrics.json), [precisión](checks/precision/metrics.json) y [final](checks/final/metrics.json).

La copia reversible baseline/original.tgz contiene código, dependencias declaradas con su lock, capturas, modelo y build iniciales. Para revisarla sin sobrescribir la versión vigente, crea una carpeta vacía y extrae allí el archivo. No incluye node_modules, cachés ni el directorio .git.

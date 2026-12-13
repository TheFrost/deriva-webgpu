# Deriva · Auditoría y cambios (copia _claude_)

Comparativa: `checks/claude/comparativa.png`. Capturas sueltas en `checks/claude/antes` y `checks/claude/despues`.

## Errores encontrados

| # | Error | Dónde | Solución |
| --- | --- | --- | --- |
| 1 | `gltf.scene` es un `Group` y se renderizaba sin `THREE.Scene`. Three usa entonces una escena vacía para sombras y entorno: las sombras nunca se dibujaron. Por eso en DIAGNOSTICO.md las pruebas de sombra y bias daban imágenes casi idénticas. | `src/main.js` | Escena real que contiene el modelo |
| 2 | Cuatro de las cinco luces no proyectaban sombra. El contraluz atravesaba la cabeza. | `src/light.js` | Dos luces con sombra y un entorno de estudio (PMREM) |
| 3 | El punto neutro de la mirada era el centro de la ventana. Con el cursor sobre la cara, miraba hacia arriba. | `src/gaze.js` | El cero está entre los ojos proyectados (`aim`) |
| 4 | Relieve por derivadas de pantalla, en bloques de 2×2 píxeles | `src/stone.js` | Ruido vectorial en espacio de reposo con atenuación por distancia |
| 5 | Nuca hueca, pelo suelto, labios y párpados dentados, rayón nasolabial | `.blend` | Escultura nueva |
| 6 | AO sin comprimir en el GLB (casi 1 MB) y normales a 22 bits | `scripts/export.py` | Cuantización y Meshopt en `scripts/pack.mjs` |

## Blender

Archivo: `/Volumes/Workspace/Blender/Human/Night_Pilot_2026-12-11/_claude_David_Rig_04.blend`. El original no se modificó.

- Cabeza y cuerpo: shape key `Claude_Anatomy`. Bájalo a 0 para volver a la escultura anterior.
- Pelo: malla nueva en `Frost_Hair_Carved`. El anterior queda oculto como `Hair_R05_previous`.
- `scripts/sculpt.sh` reconstruye el archivo **desde el original** y sobrescribe la copia. Si retocas la copia a mano, guárdala con otro nombre y expórtala con `SOURCE=/ruta/archivo.blend npm run export`.
- Ajustes: `scripts/sculpt/face.py` (metros, en coordenadas del rostro) y `scripts/sculpt/hair.py` (línea del pelo en `LINE`, filas de rizos en `layout`).

## Material

`carraraDefaults` en `src/stone.js`: `veins`, `stains`, `clouds`, `recess` (pátina en huecos), `roughness`, `scatter` y `glow` (luz bajo la superficie). COLOR_0 guarda datos, no color: R oclusión de contacto, G visibilidad amplia, B grosor.

## Medidas

Chrome, WebGPU, Apple metal-3, lienzo de 2520 × 1575, GPU sin límite de refresco (`node scripts/gpu.mjs [proyecto]`).

| | Original | Copia |
| --- | ---: | ---: |
| Cuadro, mediana | 12,2 ms | 10,3 ms |
| GLB | 3 634 336 B | 2 999 120 B |
| Triángulos | 243 921 | 398 511 |
| JS minificado | 925 kB | 929 kB |

## Pendiente

- Safari y móvil físico sin probar.
- Es un acabado por código. El pelo es menos orgánico que la referencia y conviene una pasada manual en Sculpt Mode.
- Solo se esculpió lo visible en el busto. Torso, brazos, manos, piernas y paño siguen como estaban.

# David flotando · cuerpo completo

`npm run dev` → `http://127.0.0.1:5193`.
Por defecto se ve solo el torso. `?cuerpo` muestra el cuerpo completo y la palabra, `?debug` el panel, `?beauty` gira la cámara.

## Cómo funciona
- `public/david.glb`: 6 mallas, 34 huesos y un clip de 10 s. La pose flotante es la pose de enlace.
- `src/float.js` reproduce el clip. `src/gaze.js` suma encima la mirada: pecho 9 %, cuello 23 %, cabeza 46 %; los ojos cubren el resto (máx. 21°).
- `src/air.js`: sombra en el suelo que cambia con la altura y polvo. `src/stone.js`: mármol y brisa en el paño.
- La cámara web (`src/viewer.js`) manda sobre el puntero mientras funciona. Mirar a una persona se ajusta en `STARE` y en la última cifra de `CHAIN` (`src/gaze.js`).
- Con "reducir movimiento" o en táctil no sigue al puntero; con "reducir movimiento" tampoco hay bucle.

## Dónde ajustar
- Pose, amplitud y desfase del bucle: `POSE`, `SWAY` y `DRIFT` en `scripts/sculpt/pose.py`.
- Paño: `scripts/sculpt/drape.py`. Cuerpo: `body.py`. Pelo: `hair.py`.
- Reparto de la mirada: `CHAIN`, `YAW`, `UP`, `DOWN` en `src/gaze.js`.

Regenerar: `bash scripts/sculpt.sh && npm run export` (unos 8 min). Lee `David_Rig_04.blend` sin tocarlo y escribe `_claude_David_Rig_05.blend`.

## Defectos corregidos en esta fase
- Rig: 254 vértices de las manos tenían pesos de muslo o tronco; las yemas se rompían al mover la pierna.
- Rig: la cabeza giraba desde la base del cuello; ahora desde la unión con el cráneo.
- Sombras: three proyectaba con caras traseras y la luz se colaba en las axilas (`shadowSide`).

## Comprobaciones
`npm run build` (modelo, bucle, cuello, pliegues), `npm run check` (navegador, con dev abierto), `npm run check:dist`, `node scripts/gpu.mjs`.

## Límites
- Sin probar en Safari ni en móviles físicos (solo emulación táctil en Chrome).
- Con el puntero abajo del todo los ojos se quedan hasta unos 10° cortos: es el tope puesto a cuello y ojos.

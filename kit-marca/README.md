# Kit de marca de KRON

Identidad visual de @kronstudio.ar. Abre `guia-de-marca.html` para verla completa.

- `logo/`: `principal-*` (úsalo por defecto), `herramienta-*` (con cursor), `ornamental-*` (solo grande), `horizontal-*`, avatares de Instagram y `comparativa.html` con las propuestas.
- `elementos/`: vectores SVG en los colores de la marca (manchas, garabato, flecha, asterisco, esquinas de corchete, semitono, rejilla…).
- `fuente/`: `trazo-bruto.json` (K vectorizada desde la imagen de Instagram, 320 px) y `logo.json` (datos que usa el collage de Atelier).
- `ejemplos/`: placas generadas con el kit.

Regenerar: `node kit-marca/generar.js && node kit-marca/elementos.js && node kit-marca/guia.js`.

Atelier lo usa con `"kit": true` en `marca.json`: el sello del collage es el logo, las marcas de esquina son corchetes, la cabecera dice KRON, el pie el @usuario y la leyenda lleva la firma.

**Pendiente:** el logo se trazó de una imagen de 320 px. Con el archivo original (vector o PNG grande) conviene volver a trazar la K con más precisión: ejecutar `node kit-marca/trazar.js kit-marca/fuente/trazo-bruto.json ruta/al/logo.png` y regenerar.

## Centro de marca

`node kit-marca/centro.js` genera `centro-kron/index.html`: una página única con **Inicio** (siguiente publicación sugerida y posts publicados), **Piezas** (todas las tandas con su hoja de revisión, por estado: publicado, para adaptar, pruebas, archivo), **Historias** (marco, stickers y fondos para descargar), **Marca**, **Elementos**, **Sonido** y **Herramientas**.

- Servirla: `node kit-marca/centro.js --servir` (solo tu PC) o `--servir --red` (también el celular en tu Wi-Fi; se apaga solo, `--minutos N`). Entrega únicamente `centro-kron`, `kit-marca`, `salida-atelier` y `plan-instagram`, en solo lectura.
- Clasificar una carpeta nueva: edita `kit-marca/centro-config.json` (título, estado, nota).
- Anotar un post publicado: `node kit-marca/centro.js --registrar <enlace> "<título>" <pilar> <carpeta> <pieza>` (se guarda en `registro-publicaciones.json`).

### Calendario, Atelier y reels

- **Calendario** (pestaña del Centro): mes con el ritmo semanal (lunes herramienta, miércoles obra, viernes proceso). Tocá un día para elegir la pieza, cambiar estado y leyenda, copiar la leyenda o abrir la pieza en Atelier. Se guarda en `kit-marca/calendario.json`. Editar solo funciona en modo local (`--servir`, sin `--red`): las acciones que escriben exigen el código de seguridad de esa sesión y Host/Origin de localhost.
- **Editar en Atelier**: el Centro abre Atelier (si está apagado lo inicia) y le entrega `proyecto.json` de la pieza con el mismo traspaso de la hoja de revisión; Atelier pide confirmar antes de reemplazar lo abierto. `ATELIER_URL` cambia la dirección.
- **Reels**: `node kit-marca/reel.js <guion.json> <salida.mp4> [--narracion voz.wav --narracion-t 1.2]`. Dibuja escenas animadas en Chrome (1080×1920, 30 fps) con los colores, el logo y los elementos de la marca, y graba MP4 (H.264 + AAC) junto con el sonido sintetizado y un efecto por transición. El guion de ejemplo es `kit-marca/reels/bluebird-proceso.json`; si las escenas llevan `locucion`, se escribe un `-locucion.txt` con tiempos. La narración con voz sintética necesita una voz en español instalada en Windows (hoy no hay): hasta entonces, grabala tú y mézclala con `--narracion`. Sonido: `kit-marca/sonido.js` (`sintetizar(modo, { dur, sfx, narracion })`).

## Centro: resultados, publicar, portada, voz y piezas nuevas
Con `node kit-marca/centro.js --servir` (solo en la PC, con código de seguridad por arranque):
- **Resultados**: métricas por publicación desde la API (`resultados.json`) y alta automática en `registro-publicaciones.json`.
- **Publicar** (calendario, entradas «Listo»): primero un ensayo sin publicar y luego confirmación; una entrada no se publica dos veces.
- **Comunidad** (pestaña): rutina diaria de 15 minutos con casillas y racha (se guarda en el navegador), lista de cuentas a las que comentar (`comunidad.json`, se llena a mano: sugiere primero las que hace más que no comentás), hashtags para buscar gente nueva y, con el servidor local, «Quién ya te comenta» leído de tus últimas publicaciones (solo lectura; si el token no tiene permiso de comentarios, lo dice).
- **Página pública de Atelier** (`index.html` + `landing/img/` en la raíz del repo): presentación con ejemplos y botón «Probar Atelier» que lleva a `Grilla.html`. Se publica con GitHub Pages al subir los cambios; entonces el link de la bio puede ser `https://dady2210.github.io/atelier-modular/`. Textos para Behance, LinkedIn y Reddit en `salida-atelier/difusion/`.
- **Reels por la API oficial**: el día del calendario tiene su propia hora y su propio «Publicar el reel solo» (puede salir el mismo día que el carrusel, a otra hora). El MP4 se aloja un momento en Cloudinary (hace falta `MEDIA_HOST=cloudinary`; ImgBB no admite video), usa la portada elegida (`<id>-portada.jpg`) y la leyenda del reel (o `<id>-leyenda.txt`), y espera a que Instagram lo procese (hasta ~6 min) antes de publicar. También hay «Publicar reel ahora…» con ensayo y confirmación. Los errores de la API se traducen (token vencido, límite de uso, video aún procesándose).
- **Publicación automática** (posts, carruseles y reels): en el día del calendario poné la hora, dejá el estado en «Listo» y marcá «Publicar sola a esa hora». El programador corre dentro de `node kit-marca/centro.js --servir` (no en `--red`) y mira cada 30 s. Usa la hora del reloj de la PC, así que el Centro tiene que estar abierto a esa hora. Se desarma antes de publicar (nunca sale dos veces), hace siempre el ensayo primero, no reintenta si falla (deja el motivo en el día) y no publica si la hora quedó más de 3 h atrás.
- **Reels**: `reel.js` deja 6 portadas candidatas (`<reel>-portada-N.jpg`); elegís una en el Centro. «Grabar mi voz» mezcla tu narración y guarda la versión muda como `-sin-voz.mp4`.
- **Nueva pieza**: título, texto e imágenes de `biblioteca-kron/`; se crea en `salida-atelier/nuevas-centro/`.
Los servicios están en `centro-api.js`; las pruebas usan clientes falsos y carpetas temporales (`CENTRO_DATOS`, `CENTRO_SALIDA`, `CENTRO_BIBLIOTECA`).

## Reels con más movimiento
Escenas nuevas en `reel.js`: `palabras` (tipografía cinética con `*resaltado*`), `interfaz` (captura con cámara, recuadros que señalan y cursor que hace clic), `collage` (placas que entran girando) y `cifras` (contadores). Todas las escenas llevan fondo vivo y golpe de cámara al entrar; las transiciones son una familia de 7 formas (barra, iris, persianas, cuña, glitch, cuadrícula y zoom) que se elige sola según el tipo de escena y no repite la anterior; para forzar una, poné `"transicion": "glitch"` en la escena que entra. Ejemplo: `kit-marca/reels/atelier-por-dentro.json`. Para revisar el movimiento sin ver el video: `--cuadros 1.0,2.5,4` guarda cuadros sueltos.

- **Calendario con formato por día**: cada día muestra qué toca subir (lunes herramienta: carrusel + reel · miércoles obra: post o carrusel · viernes proceso: reel; editable en `ritmo` de `centro-config.json`). Una entrada puede llevar una pieza de imagen, un **reel** o ambas: el reel se elige entre los MP4 de `salida-atelier/reels/`, trae su leyenda (`<reel>-leyenda.txt`) y se marca «Ya lo subí» a mano porque los reels se suben desde el celular. Los chips «Carrusel · N», «Post» y «▶ Reel» se ven en la celda.
- **Presentación «KRON, por Andrés»** (`node kit-marca/presentacion.js`): carrusel de 6 placas 1080×1350, 4 historias 1080×1920 para la destacada KRON y 5 portadas de destacadas, en `salida-atelier/presentacion-andres/` (instrucciones de subida en `LEEME-subir.txt`). Los titulares se escriben en el script, sin motor de texto, para que nunca se corten. Las capturas y fotos salen de `biblioteca-kron/`.
- **Reels de funciones de Atelier**: `kit-marca/reels/atelier-carruseles.json` (texto → plan de páginas → QA → ZIP) y `atelier-fanzine.json` (modo fanzine, hoja impresa, exportar y el armado 3D). Escenas `tira` (placas de un carrusel que se deslizan sin costuras) y `secuencia` (cuadros de una animación, con `etapas` rotuladas). Usan capturas reales de la app en `biblioteca-kron/capturas/` (no se versionan) y llevan leyenda propia; sin voz hasta que se genere.

## Voz en los reels (ElevenLabs)
La narración puede venir de una grabación o de ElevenLabs: `node kit-marca/voz.js analizar <audio>` detecta las frases por los silencios y el guion las coloca en sus escenas (`narracion: { archivo, rate, grave, frases: [{ini, fin}] }`). Con eso los subtítulos usan los tiempos reales de la voz. `rate` < 1 baja el tono; `grave` (dB) refuerza los graves. El audio queda en `kit-marca/sonido/` (no lo subas al repositorio sin revisar la licencia del plan de ElevenLabs).

## Video fluido (render exacto)
`reel.js` ya no graba la pantalla en tiempo real (eso perdía cuadros cuando el equipo no daba abasto): dibuja cada cuadro en su instante exacto, lo codifica con WebCodecs (H.264 High + AAC, 30 fps) y `mp4.js` arma el archivo. Sale igual de fluido en cualquier PC. Si ese Chrome no soporta WebCodecs, cae solo al modo anterior (`tiempoReal`) y avisa en la salida.

# Atelier Modular

Editor de maquetación editorial en el navegador: abrir `Grilla.html` (no requiere servidor ni build).
Se maqueta una hoja o un doble pliego; en pliego, cada hoja es una página modular completa con su plantilla, módulos, textos y candados.

## Qué hace

- **Retículas**: modular suiza, canónica (Van de Graaf/Villard), marginalia 3+1, constructivista (módulos inclinados sobre un eje), brutalista (sangre total, canal de 2 px) y **Müller-Brockmann**: retícula derivada de la tipografía (cada campo mide un número entero de líneas y el canal es una línea, así todo cae sobre la línea base), matrices de 20, 24 y 32 campos con plantillas propias, y cuerpos de texto de una serie cerrada (6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 60, 72 pt). Las demás familias no cambian. En esta familia, **Aleatorio** y el cambio de diseño en pantalla completa **generan** la composición: construyen muchas disposiciones sobre la retícula, las puntúan con siete criterios (alineación, blanco activo, jerarquía, equilibrio asimétrico, proporciones de imagen, orden de lectura y cohesión del blanco) y dejan la mejor, sin mover los módulos bloqueados. La puntuación se ve en el panel Retícula, en la insignia de la cabecera (también si editas a mano) y en el informe tipográfico. El informe de calidad añade consejos para los criterios más flojos y un botón «Generar composición»; el botón «Aplicar estilo tipográfico suizo» pone Inter, bandera izquierda y sin silabeo ni capitular.
- **Sugerencias de composición** (informe de calidad, se pueden ocultar): líneas de más de 80 o menos de 30 caracteres y más de 4 cuerpos distintos en una página. No son errores y no cuentan en la barra de la cabecera, porque una composición de vanguardia puede romperlas a propósito.
- **Edición libre**: mover módulos con su asa ⠿ (o `Alt`+arrastrar) y redimensionarlos por bordes y esquinas, con ajuste a columnas y filas. `Mayús` al soltar = intercambiar. Teclado: flechas sobre el asa mueven; `Mayús`+flechas redimensionan. **Estirar hasta el borde de la hoja**: un módulo que toca el borde de la retícula (p. ej. la última fila en Müller-Brockmann, que reserva un margen grande) se puede estirar hasta el borde de la hoja; el recuadro de arrastre se pone ámbar y avisa de cuánto margen invade, y al llegar a un tope avisa «límite de la retícula» o «borde de la hoja». Se guarda en el módulo (`overhang`) y viaja en el .json, el PDF y el PNG. **Candado**: todo lo que muevas, estires o intercambies a mano deja el módulo con el candado, de modo que «Aleatorio», los cambios de plantilla y los textos o fotos automáticos no lo deshacen; a mano se sigue pudiendo editar, y se suelta desbloqueándolo.
- **Tipografía**: ritmo vertical gobernado por la línea base, ajuste automático de texto, silabeo español, capitular, 8 estilos.
- **Informe de calidad medido**: huérfanas, viudas, palabras sueltas, ríos, escaleras de guiones, líneas fuera de la línea base y texto cortado, calculados sobre el texto realmente maquetado.
- **Imágenes por temática, buscador web y álbum por lote**: además del banco local de 50 fotos (dominio público y CC0), en «Temas & Docs» puedes buscar fotografías por tema o personaje en **Wikipedia / Wikimedia Commons** (sin clave ni registro, con atribución en Créditos) o cargar varias fotos propias en el **Álbum local** para repartirlas de golpe por las hojas. En «Contenido con IA» puedes activar opcionalmente la búsqueda en Wikipedia según el tema.
- **Papel y paletas**: 6 papeles y 10 paletas (papel + tinta + tratamiento de imagen).
- **Favoritos**: guardan el diseño (no los textos ni las fotos) con miniatura.
- **Modo presentación** (`M`): pantalla completa; `Espacio` cambia al azar estilo, retícula, plantilla y paleta; `S` guarda el diseño en favoritos; `←` `→` recorren los favoritos.
- **Exportación**: PNG a 300 DPI, proyecto `.json` e impresión, y **PDF vectorial** (texto real, tipografías incrustadas; una página por hoja) con **opciones de imprenta**: sangrado de 3 o 5 mm (los fondos que tocan el borde llegan hasta él), marcas de corte con línea de datos, y modo CMYK (texto negro en K 100 %, fotos en DeviceCMYK). El PDF declara TrimBox y BleedBox; el tamaño final es exacto en mm. La conversión a CMYK es directa, sin perfil ICC, y no es un PDF/X certificado.
- **Fanzine de una hoja** (botón «Fanzine»): 8 páginas A7 en una hoja A4 apaisada más un reverso (cartel A4 apaisado). Un solo tema se desarrolla en las 8 páginas; cada página tiene su propio texto, fotos y plantilla de la familia de retícula activa. La barra superior muestra la hoja **tal como se imprime** (la fila de arriba, boca abajo: 5 4 3 2 / 6 7 8 1). Al exportar, PNG y PDF salen con las páginas ya colocadas y giradas, con sangrado solo por los bordes exteriores, líneas de pliegue y de corte opcionales y, si se quiere, el reverso como segunda página. La tabla de imposición es un dato (`ZINE_IMPOSITION` en `js/lib/zine.js`): haz una impresión de prueba y, si tu numeración difiere, cámbiala ahí. El volteo a doble cara depende de la impresora (opción «Girar el reverso 180°»).
- **Modo revista multipágina** (botón «Revista»): 4, 8 o 12 páginas en el formato activo, editadas por pliegos enfrentados (`Portada`, `2–3`, `4–5`…, `Contraportada`). Se exporta en **orden de lectura** o como **cuadernillo grapado a caballete** con pliegos impuestos y marcas de doblez.
- **Comparación A/B y vista de imprenta**: `Alt+C` o el botón `A/B` fija la versión A para alternar instantáneamente con B; en pantalla se puede previsualizar sangrado (3 / 5 mm) y marcas de corte, encuadrar fotos (punto focal y zoom), personalizar fondo/tinta/relleno por bloque, ocultar módulos opcionales y elegir un color de papel personalizado.
- **Tipografía por bloque**: al pulsar un bloque de la hoja se selecciona y los ajustes de espaciado entre letras y entre palabras, silabeo, equilibrado de líneas, alineación, relleno, fondo/tinta y **tipografía** afectan solo a ese bloque (`module.style`); «Todo el documento» devuelve el ajuste general, y «Quitar ajustes del bloque» lo devuelve a los valores del documento. Los bloques con ajustes propios llevan ✎ en su etiqueta y salen en el informe tipográfico. Diez tipografías a elegir (las mismas que carga la página y que incrusta el PDF).
- **Composition Engine (Fase 3)**: el Director de Arte compone cada página con una variante distinta (mosaico, foto a sangre con titular encima, tipografía gigante, tres columnas…), reproducible por semilla, con filetes, formas, bandas y folios como lenguaje gráfico. Las primitivas también están en la paleta Overprint: se mueven, se redimensionan por las esquinas y pueden ir delante o detrás del texto. `layoutgen` admite los módulos de datos y perfiles de pesos por dirección artística.
- **Revisión de calidad (Fase 6)**: el paso 4 del modal de Dirección audita la propuesta (y, con «Revisar el documento del editor», el documento real, con las mediciones de la pantalla: texto cortado, resolución de fotos y contraste medido). Puntúa 8 categorías y lista cada hallazgo con su página y una corrección concreta: escudo de legibilidad tras un texto sobre foto, color que cumple WCAG AA conservando el tono, mover un módulo que pisa a otro a un campo libre, enviar detrás del texto un elemento gráfico que lo cubre, pasar los gráficos al color de acento, quitar ornamento sobrante o acortar un texto que no cabe. «Corregir automáticamente al aplicar» aplica las seguras; sobre el documento del editor se aplican en un único cambio que `Ctrl+Z` deshace. Las sugerencias que cambian la composición (reflejar la página, acortar un texto) quedan como botón «Corregir» individual.
- **Integración y exportación (Fase 7)**: el paso 5 del modal comprueba con «Verificar guardado y exportación» que la publicación se guarda y se reabre sin pérdida (el documento pasa por el mismo camino que «Guardar .JSON» e «Importar», se compara página a página con una huella estructural y se confirma que repetir el ciclo no cambia nada), avisa de campos que se descartarían o de metadatos que no cuadran, y muestra las salidas reales con su recuento: proyecto .json, PNG a 300 DPI, PDF, SVG y, según el modo, el pack de placas de redes. «Guardar como proyecto» lo guarda en la biblioteca del navegador. En revista, «PNG de la publicación completa» exporta un ZIP con un PNG por pliego (portada, pliegos y contraportada) y deja el editor en el pliego donde estaba. Las propuestas de redes e infografía usan siempre la retícula 4×6 que exige el editor (una escuela 4×8 daba posiciones que se perdían al reabrir).
- **Continuidad narrativa (Fase 5)**: las publicaciones de varias páginas se componen como una sola obra. La curva de tensión sube hacia un clímax y alterna descansos (con 6 o más páginas se convierte una página intermedia en descanso visual; con 10 o más, dos). Todas comparten un mismo sistema de folios (esquinas exteriores en revista, contador «03/09» en redes) y un motivo geométrico que viaja de página en página y crece con la tensión. En revista, los pliegos de mayor tensión llevan una franja o un círculo que **cruza el lomo** con coordenadas alineadas a ambos lados. En el carrusel, las fotos puente se reparten entre las costuras de mayor tensión (siempre la primera, nunca saturando), los módulos esquivan la foto y cada placa anuncia la siguiente con «SIGUE 0N →». En el modal de Dirección, un panel muestra la curva, los puentes y una auditoría con puntuación.
- **Investigación visual (Fase 4)**: en «Dirección» hay un paso 1b con la biblioteca de referencias. «Investigar según mi contenido» elige los 3 patrones que mejor encajan y el Director de Arte los cita en sus propuestas y los traslada al Composition Engine como sesgo (qué composiciones se favorecen o se evitan). Puedes añadir imágenes propias con su autoría, fuente y licencia: se analizan en tu navegador y **solo se guardan los números y una miniatura, nunca la imagen**; el patrón abstracto es lo único que influye en la maqueta. La biblioteca se guarda en IndexedDB (almacén `references`) y se exporta/importa en JSON validado. Se enlazan Behance, Pinterest, Design Reviewed, Letterform Archive, SND y el Museum für Gestaltung Zürich para investigar a mano; el motor no descarga nada de ellos.
- **Fotos libres** (pestaña «Temas & Docs» → «Fotos libres (capas)»): añade fotos como capas independientes con el botón, arrastrando archivos a la tarjeta o **soltándolos directamente sobre la hoja**; también puedes arrastrar miniaturas del Álbum local (o usar «＋libre»). Cada foto se mueve arrastrando, se redimensiona por las esquinas (`Mayús` conserva la proporción) y se edita en el panel: capa delante o detrás del texto, ajuste (rellenar/entera), encuadre y zoom, rotación, opacidad, esquinas redondeadas, tratamiento (color, B/N, duotono), mezcla, sombra y borde. Se guardan en el proyecto y salen en PNG, PDF y SVG.
- **Texto sobre foto**: cuando un bloque cae sobre una fotografía recibe un fondo de legibilidad. Elige el del documento (Cristal esmerilado, Velo oscuro, Degradado, Placa de papel, Halo sin caja o Ninguno) y, si quieres, uno distinto por bloque con su opacidad y desenfoque. En el PDF el desenfoque no existe: el cristal se exporta como relleno translúcido y el degradado como velo plano.
- **Columnas del cuerpo**: al seleccionar el bloque «Cuerpo» eliges Auto, 1, 2 o 3 columnas y el medianil.
- **Formato inline**: al seleccionar texto aparece una barra con negrita, cursiva, subrayado, tachado, colores rápidos, selector de color de texto y de resaltado.
- **Zoom** (botones de la esquina inferior derecha, `+` `-` `0`, o `Ctrl` + rueda / pellizco hacia el cursor): de 50 % a 600 % sobre el ajuste a la ventana. Solo es vista: no se guarda ni cambia lo que se exporta.
- **Piezas de exportación** (botón PDF): pieza final (RGB, sin marcas), **pieza para imprenta** (marcas de corte + CMYK + sangrado), **retícula** (hoja técnica en cian), **módulos** (cajas en rojo rotuladas «TITULAR 1», «CUERPO 2»… con posición y tamaño) e **informe tipográfico** (formato, retícula, ritmo vertical, tipografías, estilo de cada módulo, fotos con su resolución efectiva y calidad medida). Retícula y módulos tienen el mismo tamaño que la pieza final y van sin fondo, así que se superponen. Una pieza = un PDF; varias = un ZIP.
- Deshacer/rehacer (`Ctrl+Z`, `Ctrl+Shift+Z`).

## Estructura

| Ruta | Contenido |
|---|---|
| `Grilla.html` | Marcado de la interfaz |
| `css/styles.css` | Estilos (hoja fija, rejilla, impresión, edición de módulos) |
| `js/lib/text.js` | Puro: escape HTML, URLs seguras, silabeo, huérfanas, titulares, capitular |
| `js/lib/project.js` | Puro: validación de proyectos y diseños, historial, geometría de la retícula (mover/redimensionar), textos por temática |
| `js/lib/quality.js` | Puro: análisis de líneas (huérfanas, viudas, ríos, guiones, línea base) |
| `js/lib/image.js` | Reducción de fotos, filtros por píxel, metadatos PNG |
| `js/lib/zine.js` | Puro: tabla de imposición del fanzine, colocación y giro de cada panel, bordes exteriores, guías de pliegue y corte, reparto de textos por página |
| `js/lib/magazine.js` | Puro: pliegos de lectura e imposición a caballete (saddle-stitch) de 4, 8 o 12 páginas, y reparto de textos por página |
| `js/lib/pdf-utils.js` | Puro: colores CSS, elección de fuente (reglas de CSS), trazados, matrices, sangrado/marcas, RGB→CMYK |
| `js/data/` | Temáticas, plantillas, formatos de papel, familias de retícula, papeles y paletas |
| `js/state.js` | Estado (hoja derecha en la raíz, izquierda en `state.left`), guardado con debounce, deshacer/rehacer |
| `js/pages.js` | Páginas del pliego y geometría de la retícula (márgenes del canon, columnas, ejes) |
| `js/palettes.js` | Papeles (incl. color personalizado) y paletas |
| `js/images.js` | Banco de imágenes: carga bajo demanda, elección según el texto, hidratación, créditos |
| `js/lib/imagematch.js` | Puro: normalización y puntuación texto → etiquetas |
| `js/lib/photosearch.js` | Puro: filtrado y ranking de candidatos Wikipedia/Commons y reparto en ranuras |
| `js/media.js` | Buscador en vivo de fotos (Wikipedia) y álbum local por lote |
| `js/data/image-bank.js`, `js/data/images/` | **Generados** por `tools/`: metadatos y fotos incrustadas (una temática por archivo) |
| `tools/` | `image-bank.src.json` (lista curada) y `build-image-bank.js` (descarga, recomprime y genera el banco) |
| `js/zine.js` | Modo fanzine: cambio de panel (se intercambian los datos con la «página derecha»), barra de páginas, exportación PNG/PDF de la hoja impuesta |
| `js/magazine.js` | Modo revista multipágina (4, 8, 12 pág.), barra de pliegos y exportación lectura / caballete |
| `js/favorites.js` | Diseños favoritos |
| `js/compare.js` | Captura y alternancia rápida entre versión A y versión B (`Alt+C`) |
| `js/stage.js` | Hoja de tamaño fijo (1 px = 1 pt) escalada con `transform`, formatos, reglas, pliego |
| `js/quality.js` | Medición del texto maquetado |
| `js/typography.js` | Ritmo vertical, ajuste de texto, asentamiento a la línea base |
| `js/render.js` | Render de módulos, edición en línea, guías |
| `js/actions.js` | Acciones del usuario (retícula, temáticas, fotos) |
| `js/layout-edit.js` | Mover y redimensionar módulos |
| `js/export.js` | PNG 300 DPI, JSON, impresión |
| `js/pdf.js` | PDF vectorial (pdf-lib + fontkit) y diálogo de piezas |
| `js/pdf-layers.js` | Hojas técnicas en PDF: retícula (cian) y módulos (rojo, rotulados) |
| `js/report.js` | Informe tipográfico en PDF |
| `js/autofix.js` | Corrección automática del informe de calidad (ajusta el espaciado de cada bloque con problemas y acorta lo que no cabe) |
| `js/export-check.js` | Revisión previa a exportar: textos cortados, fotos de baja resolución, módulos fuera de la caja |
| `js/lib/brockmann.js` | Puro: retícula derivada de la tipografía (campos de líneas enteras, márgenes), serie de cuerpos, medida de línea |
| `js/lib/layoutgen.js` | Puro: evaluación (siete criterios) y generación de composiciones con las reglas de Müller-Brockmann |
| `js/generator.js` | Aplica la generación a las hojas, puntuación visible y botón «Generar composición» |
| `js/lib/composition-engine.js` | Puro: Composition Engine (Fase 3). Arquetipos por rol de página (portada, apertura, reportaje, gran dato, gran cita, manifiesto, descanso, cierre) con 2 a 6 variantes cada uno; elige la variante puntuando con `layoutgen` (pesos de la escuela), premia las etiquetas de la dirección y evita repetir variante o esquema entre páginas seguidas; curva de tensión narrativa; lenguaje gráfico con primitivas overprint (filetes, formas, folios y un motivo recurrente) |
| `js/lib/quality-reviewer.js` | Puro: Quality Reviewer (Fase 6). Auditoría a nivel de publicación en 8 categorías (jerarquía, legibilidad y contraste WCAG, colisiones, equilibrio, densidad, coherencia con la dirección, continuidad y producción), integra las mediciones reales de `export-check.js` y produce un plan de correcciones como datos que se aplica a un DesignSpec o al documento del editor |
| `js/lib/publication-integrity.js` | Puro: Integración y exportación (Fase 7). Huella estructural de un documento (sistema, páginas, pliegos, placas y metadatos), comparación con diferencias localizadas, verificación de ida y vuelta JSON con la validación del proyecto y plan de salidas reales por modo con avisos |
| `js/lib/narrative-continuity.js` | Puro: Narrative Continuity Engine (Fase 5). Arco de tensión y densidad por página (gancho, ascenso, clímax, descanso, resolución, cierre) con descansos garantizados y sin más de tres páginas seguidas de la misma densidad; sistema de folios; motivo geométrico recurrente; puentes que cruzan el lomo entre páginas enfrentadas; coreografía de fotos puente del carrusel; auditoría de continuidad |
| `js/lib/visual-research.js` | Puro: Visual Researcher (Fase 4). Catálogo base de 14 principios editoriales (no obras), analizador de referencias propias a partir de píxeles (columnas, blanco, densidad, jerarquía, fotografía, paleta), patrón abstracto reutilizable, registro con procedencia y licencia, emparejamiento con el contenido y sesgo de composición |
| `js/lib/zip.js` | Puro: ZIP sin compresión para entregar varios PDF |
| `js/presentation.js` | Modo presentación |

## Tipografías

Las diez familias vienen de **Google Fonts** (Anton, Cinzel, Cormorant Garamond, Inter, JetBrains Mono, Merriweather, Oswald, Playfair Display, Space Grotesk y Syne, todas con licencia SIL OFL). En pantalla se cargan desde la hoja de estilos de Google Fonts; el PDF incrusta las mismas familias desde el paquete **@fontsource** (los archivos de Google Fonts publicados en npm, servidos por jsDelivr). Necesitan conexión: sin ella el PDF sustituye por Helvetica y lo avisa.

## Banco de imágenes

Las fotos vienen de Wikimedia Commons y solo se admiten licencias que no exigen atribución (dominio público y CC0); cada entrada guarda el enlace a su página de origen para verificarlo. Están a resolución de pantalla (1000 px por el lado largo): para impresión de calidad, sube tus propias fotos.

Para añadir o cambiar imágenes: edita `tools/image-bank.src.json` (archivo de Commons, título, etiquetas) y ejecuta `npm run build:images` (necesita Chrome y conexión). Las etiquetas deben ser palabras sueltas en minúsculas y sin acentos: los tests lo comprueban.

## Pruebas

```
npm test           # unitarias (node --test, sin dependencias, Node 20+)
npm run test:e2e   # en navegador real (Chrome headless por CDP)
```

- Las **unitarias** cubren las librerías puras y los archivos de datos (p. ej. que cada temática tenga todas las claves).
- Las **e2e** (`tests/e2e/`) manejan la aplicación con ratón y teclado reales: edición de módulos, favoritos, presentación, doble pliego, exportación, medición de calidad y lectura del PDF con pdf.js. Necesitan Chrome (`CHROME_PATH` si no está en la ruta habitual) y conexión a internet (Tailwind, fuentes y librerías vienen de CDN). Se puede filtrar: `npm run test:e2e pdf`.

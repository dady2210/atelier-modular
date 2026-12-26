# Atelier Modular — MCP de producción (piezas de Redes en lote)

Permite pedirle a un cliente MCP (Claude, etc.) **contenido para una semana**: carruseles y placas de Redes ya compuestos y exportados, con el mismo motor, revisor de calidad y exportador que la aplicación. **0 dependencias**: Node 20+ y Chrome instalado.

> Es un servidor distinto del de Instagram (`mcp-instagram/`). Este **produce** las piezas; el otro **las publica**. Pueden usarse juntos (ver «Publicar»).

## Cómo funciona

```
Claude (redacta el texto de cada pieza)
   └─ MCP stdio ─► mcp-atelier/server.js
        ├─ leer_feed      → js/lib/feed.js           (RSS / Atom / RDF, sin navegador: no hay CORS)
        ├─ analizar       → js/lib/art-director.js   (limpieza, cifras, citas, ¿cabe?)
        └─ crear_piezas   → Chrome sin pantalla + Grilla.html (Dirección de Arte → editor Redes → PNG/JPG)
```

La redacción la hace el cliente; el MCP no inventa texto. Lo que entrega es siempre lo que saldría de la app a mano.

## Lo que lo distingue: cada dato publicado trae su prueba

Un generador de carruseles te da imágenes. Este además te da **el expediente de cada cifra y cada cita** que sale en ellas:

- Por pieza declaras `respaldo`: para cada dato, la fuente, el enlace y **la frase textual** de la fuente donde aparece.
- El servidor extrae del texto todas las cifras (porcentajes, «N de cada M», montos, «N veces») y las citas, y las cruza con tu respaldo. Cada una queda **respaldada**, **sin respaldo**, **no coincide** (la frase de la fuente no contiene ese número: por ejemplo escribiste 8,8% y la fuente dice 88%) o **traducida** (hay que compararla con el original).
- Se escribe `verificacion.json` por pieza y una **hoja de revisión** `revision.html` para toda la tanda: las placas, la leyenda, avisos y la tabla de datos con su prueba y enlace, con casilla «Aprobada» por pieza. Se abre con doble clic, sin servidor.
- `listoParaPublicar` solo es `true` si todos los datos están respaldados, la calidad es ≥ 85, no sobra texto y ninguna placa tiene la hoja medio vacía.

Límite honesto: «respaldada» significa que la frase declarada contiene el dato. No comprueba que la fuente sea cierta ni que la frase exista de verdad en esa página: eso lo decides tú abriendo el enlace.

## Registro

Añade el servidor a la configuración MCP de tu cliente (ver `mcp-config.example.json`):

```json
{
  "mcpServers": {
    "atelier-produccion": {
      "command": "node",
      "args": ["D:/TIPOGRAFIA/mcp-atelier/server.js"]
    }
  }
}
```

En Claude Code: `claude mcp add atelier-produccion -- node D:/TIPOGRAFIA/mcp-atelier/server.js`.

Requisitos: Chrome en una ruta habitual (o `CHROME_PATH=ruta/chrome.exe`) y conexión a internet (la app carga Tailwind, fuentes y librerías de un CDN, como en las pruebas e2e).

## Herramientas

| Herramienta | Para qué |
|---|---|
| `leer_feed` | Lee un feed por enlace o XML y devuelve las notas (título, medio, fecha, autoría, licencia, resumen, texto opcional). Marca las que solo traen resumen. Rechaza direcciones de la red local. |
| `analizar` | Limpia un texto y devuelve titular, cifras clave, citas, comparativas, propuestas con puntaje y si cabe en N placas. |
| `crear_piezas` | Compone y exporta hasta 14 piezas por llamada, con verificación de datos y hoja de revisión. |
| `guardar_marca` / `leer_marca` | Guarda (en `marca.json`) o lee el kit de marca que se aplica a todas las piezas. |

### Texto de cada pieza

El análisis entiende este formato (el prompt de redacción de la app pide lo mismo):

```
Titular
Bajada de una frase

Párrafo corto, una idea.

Párrafo corto, otra idea.

Desocupación: 8,3%          ← datos: «Etiqueta: valor», uno por línea
«Texto de la cita» — AUTORÍA

Fuente: Medio, título breve ← se quita del cuerpo y va a fuentes.txt
```

### `crear_piezas`

| Parámetro | Descripción |
|---|---|
| `piezas[]` | `texto` (obligatorio), `id`, `titulo`, `placas` (1–10), `formato`, `propuesta` (0–2), `semilla`, `direccion`, `fuentes[]`, `leyenda`, `respaldo[]`, `imagenes[]` |
| `respaldo[]` | Por dato: `{ dato: "88%", fuente, url, evidencia: "frase textual de la fuente", traduccion? }`. Sin esto, el dato sale «sin respaldo». |
| `imagenes[]` | Archivos propios png/jpg/webp (≤ 6 MB, máx. 6) con `{ ruta, credito, licencia }`: sustituyen a las fotos del banco; el crédito va a `fuentes.txt`. Con `ATELIER_IMAGES_DIR` se limita la carpeta de donde se pueden leer. |
| `marca` | Kit de marca de la llamada (si falta, el de `marca.json`): `nombre` (sale en la cabecera de cada placa), `handle`, `escuela`, `tipografia`, `papel`, `acento`, `densidad`, `capitular`, `fotos`, `firma_leyenda`, `hashtags[]`. Lo que digan `direccion` o la pieza gana. |
| `carpeta` | Subcarpeta dentro de `salida-atelier/` (por defecto `semana-AAAA-MM-DD`). No admite rutas absolutas ni `..`. |
| `formato` | `ig_portrait` 1080×1350 (por defecto), `ig_story` 1080×1920, `square` 1080×1080 |
| `placas` | Placas por defecto (8). `1` = placa suelta. Máximo 10 (límite de un carrusel). |
| `direccion` | `escuela`, `tipografia`, `papel`, `acento` (`#rrggbb`), `fotos`, `densidad`, `capitular`. Lo que falte lo decide el Director de Arte. |
| `salida` | `png`, `jpg` o `ambos` (por defecto). Instagram exige JPG. |
| `borrador_instagram` | `true` guarda cada pieza como borrador en `mcp-instagram/outbox/` (no publica nada). |

Por pieza se crea `salida-atelier/<carpeta>/<id>/`:

```
01-hook.png / .jpg   02-editorial.png / .jpg   …   (una por placa)
proyecto.json        ← se reabre en el editor con «Importar»
verificacion.json    ← cada cifra y cita con su estado, fuente y evidencia
revision.html        ← (en la carpeta de la tanda) hoja para revisar y aprobar todo
fuentes.txt          ← fuentes declaradas + las «Fuente:» detectadas en el texto
leyenda.txt          ← si diste `leyenda`
```

La respuesta trae, por pieza: dirección elegida, puntaje de calidad (revisor con medición real), correcciones aplicadas, avisos (texto que sobra, titulares recortados) y qué tamaño resolvería un exceso de texto.

La carpeta de salida base se cambia con `ATELIER_OUT_DIR`.

## Ejemplo: una semana

> «Hazme contenido de divulgación sobre El Niño para una semana en Redes. Lunes: carrusel de datos. Martes: una cita. Miércoles: carrusel explicativo. Jueves: una placa. Viernes: resumen. Usa estos feeds: … Estilo suizo, acento azul.»

El cliente: 1) `leer_feed` de cada enlace; 2) redacta cada pieza con las notas como fuentes (reescribiendo, usando solo cifras que aparezcan en ellas, citándolas); 3) `analizar` si quiere comprobar que cabe; 4) `crear_piezas` con las cinco piezas; 5) lee el informe y corrige lo que avise (por ejemplo, subir `placas` o acortar).

## Publicar

Con `borrador_instagram: true` cada pieza queda en la bandeja de `mcp-instagram`. Después, con ese servidor: `instagram_list_drafts` y `instagram_publish_draft` (usa `dry_run: true` para validar sin publicar). Publicar requiere tus credenciales en `mcp-instagram/.env`; revisa siempre las piezas antes.

## Seguridad y límites

- `leer_feed` solo abre `http(s)` y rechaza `localhost`, redes privadas y direcciones de enlace local, porque el enlace puede venir de contenido ajeno.
- Los archivos solo se escriben dentro de la carpeta de salida; los nombres se normalizan.
- Una sola sesión de Chrome a la vez (las llamadas se encolan). Cuenta unos 4–12 s por pieza.
- Solo modo **Redes**. Revista, fanzine e infografía siguen siendo de la app.
- No busca ni descarga fotos. El banco de la app trae fotos de archivo que casi nunca tienen que ver con el tema, así que por defecto (`fotos: "abstracto"`) se sustituyen por composiciones geométricas en el color de acento. Con `fotos: "banco"` se dejan las del banco. Las fotos propias se ponen después en el editor (`proyecto.json`).
- Las placas sueltas (`placas: 1`) usan plantillas verticales propias (titular gigante, foto con titular, cita, cifras con gráfico) que llenan la hoja. La variante de cita o de cifras solo se elige si el texto trae una cita real o al menos dos cifras.
- Si el texto no trae citas, la placa de cita destaca una frase del propio texto que no se lea ya en el cuerpo, **sin autoría inventada**.
- Además del revisor de la app, cada placa exportada se mide en píxeles (sin dependencias): si el 18 % inferior o el 25 % superior de la hoja está vacío, o casi no hay contenido, sale como aviso y la pieza no queda «lista».
- Los datos «Etiqueta: valor» del texto alimentan las tarjetas de cifras y el gráfico; si no los pones, el motor intenta sacarlos de las frases y las etiquetas salen peores.
- El revisor mide la composición, no verifica hechos: **revisa los datos antes de publicar**.
- Respeta la licencia del contenido que uses como fuente.

## Abrir una pieza en Atelier desde la hoja de revisión

Cada pieza de `revision.html` tiene un botón **Abrir en Atelier ↗**: abre el editor con esa pieza ya cargada (retícula, textos, colores, fotos), para retocarla a mano, y además un enlace para descargar su `proyecto.json`.

- Atelier tiene que estar en marcha: `npm start` (sirve en `http://127.0.0.1:4173/Grilla.html`). Si lo sirves en otra dirección, define `ATELIER_URL` antes de generar las piezas.
- La hoja le entrega el proyecto a la ventana que ella misma abrió (`postMessage`); Atelier solo lo acepta de esa ventana y después de que confirmes, porque reemplaza lo que tengas abierto (Ctrl+Z lo recupera).
- Si el navegador bloquea la ventana emergente, permítela para la hoja, o descarga `proyecto.json` y usa «Importar proyecto».
- Las propuestas de dirección de arte se pueden pedir por nombre en cada pieza: `"propuesta": "Editorial Suizo"` (el orden numérico cambia con el texto).

## Calidad automática: una idea por placa y autocorrección

- **Una idea por placa** (`flujo`): si los párrafos del texto casan con el número de placas (portada + un párrafo por placa), cada párrafo es una placa: su primera frase es el titular y el resto el cuerpo. Sin duplicar texto, sin cortes a mitad de frase y con composiciones compactas que llenan la hoja. `"flujo": "placas"` lo fuerza; `"flujo": "continuo"` reparte un artículo largo como en una revista. Por defecto es automático.
- **Autocorrección** (`intentos`, por defecto 6): cada placa exportada se mide en píxeles. Si una pieza sale con huecos o texto sobrante, se prueban otras semillas de composición (con la misma propuesta y la misma marca) y se conserva la mejor. `"intentos": 1` la desactiva. El resultado indica la `composicion` elegida.
- En Redes el motor ya no pone un segundo folio dentro de la placa, no fuerza placas de «descanso», no dibuja filetes ni motivos sobre el texto, y no muestra rótulos internos («Editorial Suizo», «Edición especial»).
- Una pieza sin cifras ni citas cuenta como verificada: no hay nada que respaldar.
- **Figuras con sentido**: sin imágenes propias, cada placa recibe una ilustración vectorial según lo que dice su titular y su texto visible: retícula → módulos, tipografía → una letra gigante, IA → red de nodos, proceso → pasos, jerarquía → barras, color → muestras, marca → monograma, texto → líneas de lectura. Si ningún tema encaja, se usa el del título de la pieza. `"figura": "ia"` (u otro motivo) lo fuerza para toda la pieza; con `imagenes` o `fotos: "banco"` no se dibuja nada. Cada dibujo está pensado para recortarse bien a cualquier caja de la placa.
- **Visual primero** (`visual: true`, por llamada o por pieza): la imagen llena cada placa (≥ 60 %), el titular son pocas palabras sobre un degradado suave y el texto largo no va en la placa sino a la **leyenda del post** (si no pasas `leyenda`, se arma con el texto). Pide `imagenes` (una por placa, hasta 10; si faltan, se repiten en orden). Las imágenes van a color: el filtro de fotos del estilo se desactiva salvo que pidas `direccion.fotos`. `tratamiento` las unifica: `bn`, `duotono` (negro + acento + papel), `trama` (semitono), `grano` o `alterno`. El resultado trae `visual` con el % de imagen y las palabras de cada titular, y avisa si baja de 60 % o un titular pasa de 9 palabras.
- **Collage** (`collage: 'auto'`, con `visual`): cada imagen se compone en el lienzo con formas de color, rejilla, arco, número gigante, garabatos, asteriscos, puntos de semitono, sello de marca y marcas de registro; las plantillas rotan sin repetirse seguidas. El lettering sobre negro se **funde** con el fondo («screen»: el negro desaparece) y los bocetos sobre papel con «multiplicar»; un PNG con transparencia se trata como recorte. Los bordes de la imagen se difuminan. El titular sigue siendo texto editable de Atelier (el arte es solo la imagen). `collage: 'panorama'` arma una sola tira que cruza todas las placas (manchas, garabato y flechas en las costuras). `marco: 'ventana' | 'telefono'` enmarca capturas de pantalla de herramientas y deja la portada con el titular en banda. Límite: no recorta sujetos de fotos normales (eso pide un modelo de visión); pasa PNG ya recortados si los necesitas.
- **Paleta de KRON** (guardada en `marca.json`): negro `#0e0e10` y papel como bases, naranja `#f26a21` de acento, **dorado** `#e0a526` (obra) y **cian** `#21a08a` (herramientas) de apoyo. La pieza elige su apoyo con `pilar`: `obra` → dorado, `herramienta` → cian, `proceso` → solo el acento. El apoyo luce sobre fondo negro; sobre naranja o papel se usa el acento.
- Biblioteca de imágenes propia: `node mcp-instagram/descargar-biblioteca.js --cantidad 60` baja tus publicaciones con la API oficial (solo lectura; usa `IG_ACCESS_TOKEN` de `mcp-instagram/.env`) a `biblioteca-kron/` (fuera de git) con un `indice.json` de textos, fechas y métricas.
- El revisor de píxeles también avisa de un **hueco en medio** de la hoja (≥ 30 % de la altura entre dos zonas de contenido) y la autocorrección lo penaliza.

# Atelier Modular — Puente local + Servidor MCP para Instagram

Publica **carruseles 4:5 (2–10 placas)**, **posts simples** e **historias 9:16** directamente desde [Grilla.html](../Grilla.html) o desde este chat mediante **MCP**, usando **exclusivamente la Instagram Graph API oficial** y **0 dependencias externas** (Node.js 20+ puro).

Tus tokens viven solo en `mcp-instagram/.env` en tu máquina: **nunca** se escriben ni se guardan en el navegador ni en `localStorage`.

---

## Arquitectura

```
Grilla.html (botón Instagram en Redes / Exportar)
   ├── POST http://127.0.0.1:3847/publish  ──► bridge-server.js ──► Cloudinary/ImgBB (HTTPS temporal) ──► Meta Graph API
   └── POST http://127.0.0.1:3847/drafts   ──► outbox/<draft-id>/ (manifest.json + 01-*.jpg...)
                                                               ▲
Antigravity / Claude / cliente MCP (stdio) ──► mcp-server.js ──┘ (publica borradores o archivos locales .jpg)
```

---

## Paso 1: Configurar tu cuenta profesional y credenciales de Meta

1. Verificá que tu cuenta sea **Profesional (Creator o Business)**.
2. Creá una App en [Meta for Developers](https://developers.facebook.com/):
   - **Opción Instagram Login (`graph.instagram.com`)**: agregá el producto *Instagram* → *Configuración de API con inicio de sesión de Instagram*. Permisos: `instagram_business_basic`, `instagram_business_content_publish`. Tu token empieza con `IG...`.
   - **Opción Facebook Login (`graph.facebook.com`)**: vinculá tu cuenta profesional a una Página de Facebook y generá un token con `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`. Tu token suele empezar con `EAA...`.
3. Copiá el **token de larga duración** (`IG_ACCESS_TOKEN`) y el **ID numérico de Instagram** (`IG_USER_ID`).

## Paso 2: Configurar almacenamiento HTTPS temporal gratuito

Meta **no acepta archivos binarios locales**; cada placa JPEG debe tener una URL pública HTTPS mientras Meta la descarga.

- **Cloudinary (recomendado, gratis)**: creá una cuenta en cloudinary.com, copiá `CLOUD_NAME`, `API_KEY` y `API_SECRET`. Con `CLOUDINARY_AUTO_DELETE=true`, cada placa se elimina inmediatamente después de publicar (o incluso si ocurre un error).
- **ImgBB (alternativa rápida, gratis)**: sacá una `API_KEY` en api.imgbb.com. Las placas se suben con `expiration=600` (se auto-eliminan a los 10 minutos).

## Paso 3: Crear `.env`

Copiá `.env.example` como `mcp-instagram/.env` y completá tus claves:

```powershell
Copy-Item d:\TIPOGRAFIA\mcp-instagram\.env.example d:\TIPOGRAFIA\mcp-instagram\.env
```

---

## Paso 4: Uso desde Atelier Modular (`Grilla.html`)

1. Iniciá el puente local con cualquiera de estas dos opciones:
   - Doble clic en `mcp-instagram\iniciar-puente.bat`
   - O en terminal: `npm run ig:bridge`
2. Abrí `Grilla.html` → entrá a **Redes** (Carrusel 4:5, Historia 9:16, Serie) → pulsá el botón **Instagram** (o **Exportar → Publicar en Instagram…**).
3. Verificá que el estado diga **Conectado** (`@tu_usuario` y cupo disponible).
4. Editá el *copy* (podés pulsar **Sugerir copy**), dejá activado **Modo prueba (Dry Run)** la primera vez para validar sin publicar, y cuando estés listo desactivalo y pulsá **Publicar en Instagram**.

---

## Paso 5: Uso desde Antigravity (Servidor MCP stdio)

Copiá el contenido de [`mcp-config.example.json`](./mcp-config.example.json) dentro de tu archivo global `~/.gemini/config/mcp_config.json` (fusionando bajo `"mcpServers"`):

```json
{
  "mcpServers": {
    "atelier-instagram": {
      "command": "node",
      "args": [
        "D:/TIPOGRAFIA/mcp-instagram/mcp-server.js"
      ]
    }
  }
}
```

### Herramientas MCP incluidas

| Herramienta | Qué hace |
| :--- | :--- |
| `instagram_status` | Verifica `.env` (sin mostrar secretos), `@username` y cupo 24 h. |
| `instagram_publish_carousel` | Publica 2–10 placas JPEG (o 1 sola imagen) desde archivos locales `.jpg`, data URLs o URLs HTTPS. |
| `instagram_publish_stories` | Publica 1–10 historias 9:16 en secuencia. |
| `instagram_list_drafts` | Lista los borradores guardados desde `Grilla.html` en `outbox/`. |
| `instagram_publish_draft` | Publica un borrador por `draft_id` (o `"latest"` para el último guardado). |

> **Tip:** desde `Grilla.html` podés pulsar **Guardar borrador MCP**, y luego pedirme en el chat: *"Publicá el último borrador de Instagram en dry run primero"*.

---

## Seguridad y límites oficiales de Meta

- El puente HTTP escucha **únicamente en `127.0.0.1`** y rechaza peticiones desde orígenes web externos (`403`).
- `mcp-instagram/.env` y `mcp-instagram/outbox/` están en `.gitignore`.
- Carruseles por API oficial: **2 a 10 placas** en **JPEG** (máx. **8 MB** por placa, relación de aspecto entre `4:5` y `1.91:1`).
- Límite de publicación: hasta **100 publicaciones / 24 h** (un carrusel cuenta como 1).

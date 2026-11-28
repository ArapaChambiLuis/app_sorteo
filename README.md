# App de sorteo para charlas

Los asistentes escanean un QR, abren una página y dejan sus **nombres y apellidos**.
Desde otra pantalla (protegida con clave) se hace el **sorteo** entre los registrados.

Todo corre en tu cuenta AWS, en un solo stack de CloudFormation, con el tag
**`app=app-sorte`** en cada recurso. Al terminar el evento se borra todo con un comando.

## Arquitectura

```
 Asistente (celular) ──QR──▶ CloudFront ──▶ S3 (index.html, sorteo.html)
                                  │
                                  └── /api/* ──▶ API Gateway (HTTP) ──▶ Lambda ──▶ DynamoDB
```

| Recurso | Para qué |
|---|---|
| S3 (privado) + CloudFront | Sirve el front por HTTPS. El mismo dominio atiende `/api/*`, así no hay CORS. |
| API Gateway HTTP API | Rutas `POST /api/registro` (público) y `/api/admin/*` (con clave). Limitado a 25 req/s. |
| Lambda (Node.js 22) | Registra, lista, sortea y borra. El código está dentro de `infra/template.yaml`. |
| DynamoDB (on-demand) | Guarda a los participantes. |
| CloudWatch Logs | Logs de la Lambda, 7 días de retención; se borran con el stack. |

Costo: con el uso de una charla queda prácticamente dentro de la capa gratuita (centavos como máximo).

### Cómo funciona el sorteo

- El ganador lo elige **el servidor** con `crypto.randomInt` (aleatorio criptográfico). La animación de nombres en pantalla es solo visual.
- Cada ganador queda marcado y **no vuelve a salir** en los siguientes sorteos (útil si hay varios premios).
- No se puede registrar dos veces el mismo nombre completo (ignora mayúsculas, tildes y espacios), y el celular recuerda que ya se registró.

## Requisitos

- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) con credenciales configuradas (`aws configure` o `aws sso login`).
- Bash (Linux, macOS, WSL o Git Bash en Windows).
- Node.js 18+ solo si quieres probar en local o correr los tests.

## Desplegar

```bash
./scripts/deploy.sh
```

Opcionalmente:

```bash
AWS_REGION=us-east-1 STACK_NAME=app-sorteo ADMIN_KEY='mi-clave-segura' ./scripts/deploy.sh
```

La primera vez tarda unos 5 minutos (CloudFront). Al final imprime:

- **Registro (QR)**: la URL a la que apunta el QR.
- **Sorteo**: `https://…cloudfront.net/sorteo.html`.
- **Clave admin**: si no diste `ADMIN_KEY`, se genera una y se guarda en `.admin-key` (no se sube a git).

Volver a correr `deploy.sh` actualiza el stack y el front, y conserva la clave.

## Usar en el evento

1. Abre la URL de **Sorteo** en la laptop del proyector y entra con la clave.
2. Pulsa **Mostrar QR** para proyectarlo, o **Descargar PNG** para ponerlo en tus diapositivas.
3. Los asistentes escanean y se registran. El contador se actualiza solo cada 5 segundos.
4. Pulsa **Sortear**. Repite para cada premio.
5. **Exportar CSV** descarga la lista con los ganadores. **Borrar todo** vacía la lista (para reusar la app en otra charla).

## Eliminar todo

```bash
./scripts/destroy.sh        # pide escribir "borrar" para confirmar
./scripts/destroy.sh -y     # sin confirmación
```

Vacía el bucket, borra el stack (CloudFront puede tardar varios minutos) y al final lista
los recursos que aún tengan el tag `app=app-sorte` (debería no salir nada).

Para revisarlo a mano:

```bash
aws resourcegroupstaggingapi get-resources --tag-filters Key=app,Values=app-sorte
```

> Usa el mismo `STACK_NAME` y `AWS_REGION` que en el despliegue si los cambiaste.

## Probar en local (sin AWS)

```bash
npm run dev     # http://localhost:8080  ·  sorteo en /sorteo.html con la clave "clave-local"
npm test
```

El servidor local ejecuta el mismo código de la Lambda (lo lee de `infra/template.yaml`)
con una base de datos en memoria.

## Estructura

```
infra/template.yaml   Toda la infraestructura (y el código de la Lambda)
frontend/             index.html (registro), sorteo.html (admin + QR), estilos, librería QR
scripts/deploy.sh     Despliega / actualiza
scripts/destroy.sh    Elimina todo
dev/                  Servidor local y harness de la Lambda
tests/                Tests de la API
```

La librería de QR (`frontend/vendor/qrcode.js`) es
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) de Kazuhiko Arase, licencia MIT.

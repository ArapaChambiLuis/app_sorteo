#!/usr/bin/env bash
# Despliega (o actualiza) la app de sorteo en tu cuenta AWS.
# Requisitos: AWS CLI v2 configurado (aws configure / aws sso login).
#
# Variables opcionales:
#   STACK_NAME  nombre del stack de CloudFormation (por defecto: app-sorteo)
#   AWS_REGION  region (por defecto: la de tu perfil, o us-east-1)
#   ADMIN_KEY   clave de la pantalla de sorteo (si no la das se genera una)
#   APP_TAG     valor del tag "app" (por defecto: app-sorte)
set -euo pipefail

cd "$(dirname "$0")/.."
STACK_NAME="${STACK_NAME:-app-sorteo}"
AWS_REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null || true)}"
AWS_REGION="${AWS_REGION:-us-east-1}"
APP_TAG="${APP_TAG:-app-sorte}"
export AWS_REGION AWS_DEFAULT_REGION="$AWS_REGION"
KEY_FILE=".admin-key"

echo "==> Cuenta: $(aws sts get-caller-identity --query Account --output text)  Region: $AWS_REGION  Stack: $STACK_NAME"

PARAMS=("AppTag=$APP_TAG")
if [[ -z "${ADMIN_KEY:-}" && -f "$KEY_FILE" ]]; then
  ADMIN_KEY="$(cat "$KEY_FILE")"
fi
if [[ -z "${ADMIN_KEY:-}" ]]; then
  if aws cloudformation describe-stacks --stack-name "$STACK_NAME" >/dev/null 2>&1; then
    echo "==> El stack ya existe: se conserva la clave de administrador anterior."
  else
    ADMIN_KEY="$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 16)"
    echo "==> Clave de administrador generada (guardada en $KEY_FILE)."
  fi
fi
if [[ -n "${ADMIN_KEY:-}" ]]; then
  if (( ${#ADMIN_KEY} < 8 )); then echo "ADMIN_KEY debe tener al menos 8 caracteres" >&2; exit 1; fi
  printf '%s' "$ADMIN_KEY" > "$KEY_FILE"; chmod 600 "$KEY_FILE"
  PARAMS+=("AdminKey=$ADMIN_KEY")
fi

echo "==> Desplegando infraestructura (la primera vez CloudFront tarda ~5 minutos)..."
aws cloudformation deploy \
  --stack-name "$STACK_NAME" \
  --template-file infra/template.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides "${PARAMS[@]}" \
  --tags "app=$APP_TAG" \
  --no-fail-on-empty-changeset

out() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
BUCKET="$(out BucketName)"
DIST_ID="$(out DistributionId)"
URL="$(out Url)"
SORTEO_URL="$(out SorteoUrl)"

echo "==> Subiendo el front a s3://$BUCKET ..."
aws s3 sync frontend/ "s3://$BUCKET/" --delete --cache-control "no-cache" --only-show-errors
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null

cat <<EOF

Listo.
  Registro (QR):  $URL
  Sorteo:         $SORTEO_URL
  Clave admin:    $(cat "$KEY_FILE" 2>/dev/null || echo "(la que usaste antes)")

Abre la pantalla de sorteo, entra con la clave y usa "Mostrar QR" para proyectarlo
o descargarlo. Cuando termine el evento: ./scripts/destroy.sh
EOF

#!/usr/bin/env bash
# Elimina TODO lo creado por deploy.sh (front, API, base de datos y logs).
# Los participantes registrados se pierden: exporta la lista antes si la necesitas.
set -euo pipefail

cd "$(dirname "$0")/.."
STACK_NAME="${STACK_NAME:-app-sorteo}"
AWS_REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null || true)}"
AWS_REGION="${AWS_REGION:-us-east-1}"
APP_TAG="${APP_TAG:-app-sorte}"
export AWS_REGION AWS_DEFAULT_REGION="$AWS_REGION"

if ! aws cloudformation describe-stacks --stack-name "$STACK_NAME" >/dev/null 2>&1; then
  echo "No existe el stack $STACK_NAME en $AWS_REGION. Nada que borrar."
  exit 0
fi

if [[ "${1:-}" != "-y" ]]; then
  read -r -p "Se borrara el stack '$STACK_NAME' en $AWS_REGION con todos sus datos. Escribe 'borrar' para confirmar: " ok
  [[ "$ok" == "borrar" ]] || { echo "Cancelado."; exit 1; }
fi

BUCKET="$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)"
if [[ -n "$BUCKET" && "$BUCKET" != "None" ]]; then
  echo "==> Vaciando s3://$BUCKET ..."
  aws s3 rm "s3://$BUCKET" --recursive --only-show-errors || true
fi

echo "==> Borrando el stack (CloudFront puede tardar varios minutos)..."
aws cloudformation delete-stack --stack-name "$STACK_NAME"
aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME"
rm -f .admin-key

echo "==> Recursos con tag app=$APP_TAG que siguen existiendo:"
for r in "$AWS_REGION" us-east-1; do
  aws resourcegroupstaggingapi get-resources --region "$r" \
    --tag-filters "Key=app,Values=$APP_TAG" \
    --query 'ResourceTagMappingList[].ResourceARN' --output text
done | tr '\t' '\n' | sort -u | sed '/^$/d;s/^/   /' || true
echo "Eliminado. (Si arriba no aparece nada, no queda ningun recurso; el indice de tags puede tardar unos minutos en actualizarse.)"

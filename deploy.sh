#!/usr/bin/env bash
#
# Deploy Webflow JS/CSS/assets to S3 and invalidate CloudFront.
#
#   ./deploy.sh            # deploys to STAGING (default)
#   ./deploy.sh --stage    # deploys to STAGING
#   ./deploy.sh --prod     # deploys to PRODUCTION
#
# Config (buckets + distribution IDs) is read from a gitignored .deploy.env
# file. Copy .deploy.env.example to .deploy.env and fill it in.
#
# There is no build step — this repo is the static source Webflow loads.

set -euo pipefail

# --- Parse args ---------------------------------------------------------------
STAGE="stage"
case "${1:-}" in
  ""|--stage) STAGE="stage" ;;
  --prod)     STAGE="prod" ;;
  *)
    echo "Unknown argument: $1"
    echo "Usage: ./deploy.sh [--stage | --prod]"
    exit 1
    ;;
esac

# --- Load config --------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ ! -f "$SCRIPT_DIR/.deploy.env" ]]; then
  echo "Missing .deploy.env — copy .deploy.env.example to .deploy.env and fill it in."
  exit 1
fi
# shellcheck disable=SC1091
source "$SCRIPT_DIR/.deploy.env"

# Bucket region for the Webflow CDN (prod bucket is in us-east-1).
AWS_REGION="${AWS_REGION:-us-east-1}"

if [[ "$STAGE" == "prod" ]]; then
  ENV_NAME="production"
  S3_BUCKET="${PROD_S3_BUCKET:-nsd-webflow-cdn-prod}"
  DISTRIBUTION_ID="${PROD_CLOUDFRONT_DISTRIBUTION_ID:-}"
  CDN_BASE_URL="${PROD_CDN_BASE_URL:-https://cdn.nsdebatecamp.com}"
else
  ENV_NAME="staging"
  S3_BUCKET="${STAGE_S3_BUCKET:-nsd-webflow-cdn-stage}"
  DISTRIBUTION_ID="${STAGE_CLOUDFRONT_DISTRIBUTION_ID:-}"
  CDN_BASE_URL="${STAGE_CDN_BASE_URL:-https://cdn-dev.nsdebatecamp.com}"
fi

if [[ -z "$DISTRIBUTION_ID" || "$DISTRIBUTION_ID" == EXXXXXXXXXXXXX || "$DISTRIBUTION_ID" == EYYYYYYYYYYYYY ]]; then
  echo "Missing CloudFront distribution ID for '$ENV_NAME' in .deploy.env."
  echo "Copy .deploy.env.example to .deploy.env and set STAGE_CLOUDFRONT_DISTRIBUTION_ID / PROD_CLOUDFRONT_DISTRIBUTION_ID."
  exit 1
fi

# Fail early if the target bucket is missing (staging may not exist yet).
if ! aws s3api head-bucket --bucket "$S3_BUCKET" --region "$AWS_REGION" 2>/dev/null; then
  echo "S3 bucket '$S3_BUCKET' was not found in $AWS_REGION."
  echo "Create the bucket (and CloudFront distribution) before deploying $ENV_NAME."
  exit 1
fi

# --- Confirm before touching production --------------------------------------
if [[ "$STAGE" == "prod" ]]; then
  read -r -p "You are about to deploy to PRODUCTION ($S3_BUCKET). Continue? [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]] || { echo "Aborted."; exit 1; }
fi

echo "==> Deploying to $ENV_NAME (bucket: $S3_BUCKET, region: $AWS_REGION)"
cd "$SCRIPT_DIR"

# Path filters applied after each --include. Production also skips staging/
# drafts that belong on the staging CDN only.
PATH_EXCLUDES=(
  --exclude "archive/*"
  --exclude ".git/*"
  --exclude ".docs/*"
  --exclude "docs/*"
  --exclude ".DS_Store"
  --exclude "deploy.sh"
  --exclude ".deploy.env"
  --exclude ".deploy.env.example"
  --exclude "README.md"
  --exclude ".gitignore"
)

if [[ "$STAGE" == "prod" ]]; then
  PATH_EXCLUDES+=(--exclude "staging/*")
fi

# Sync one content type at a time so Content-Type / Cache-Control are correct.
# Filter order: exclude all → include extension → exclude paths that must stay out.
# Short browser cache so unfingerprinted Webflow URLs pick up changes quickly.
# CloudFront invalidation below clears the CDN edge cache after upload.
sync_assets() {
  local include_glob="$1"
  local content_type="$2"
  local cache_control="$3"

  aws s3 sync . "s3://${S3_BUCKET}/" \
    --region "$AWS_REGION" \
    --delete \
    --exclude "*" \
    --include "$include_glob" \
    "${PATH_EXCLUDES[@]}" \
    --content-type "$content_type" \
    --cache-control "$cache_control"
}

# --- Upload -------------------------------------------------------------------
echo "==> Syncing JavaScript..."
sync_assets "*.js" \
  "application/javascript; charset=utf-8" \
  "public, max-age=60, must-revalidate"

echo "==> Syncing CSS..."
sync_assets "*.css" \
  "text/css; charset=utf-8" \
  "public, max-age=60, must-revalidate"

echo "==> Syncing GIF images..."
sync_assets "*.gif" \
  "image/gif" \
  "public, max-age=300, must-revalidate"

echo "==> Syncing SVG images..."
sync_assets "*.svg" \
  "image/svg+xml" \
  "public, max-age=300, must-revalidate"

# --- Invalidate ---------------------------------------------------------------
echo "==> Invalidating CloudFront ($DISTRIBUTION_ID)..."
aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" \
  --paths "/*" \
  --query "Invalidation.Id" \
  --output text

echo "==> Done. Deployed to $ENV_NAME."
echo "    Example: ${CDN_BASE_URL}/add_family.js"

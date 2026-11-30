#!/usr/bin/env bash
# Re-export the backend's platform OpenAPI schema into openapi-platform.json.
#
# This package is built against a committed snapshot of the backend's platform
# OpenAPI schema (openapi-platform.json) rather than a live server, so the
# frontend build never needs Django running. Re-run this whenever the
# platform API shape changes, then re-run
# `bun run --filter @easybiz/api-client generate` to regenerate
# src/generated-platform and commit both files together.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../../.."

uv run python -c "
import django, os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()
from django.conf import settings
settings.ROOT_URLCONF = 'config.urls_public'
from easybiz.core.platform_api import platform_api
import json
print(json.dumps(platform_api.get_openapi_schema(), indent=2))
" > frontend/packages/api-client/openapi-platform.json

echo "Wrote frontend/packages/api-client/openapi-platform.json"

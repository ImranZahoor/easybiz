#!/usr/bin/env bash
# Re-export the backend's OpenAPI schema into openapi.json.
#
# This package is built against a committed snapshot of the backend's OpenAPI
# schema (openapi.json) rather than a live server, so the frontend build never
# needs Django running. Re-run this whenever the backend API shape changes,
# then re-run `bun run --filter @easybiz/api-client generate` to regenerate
# src/generated and commit both files together.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../../.."

uv run python -c "
import django, os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()
from easybiz.core.api import api
import json
print(json.dumps(api.get_openapi_schema(), indent=2))
" > frontend/packages/api-client/openapi.json

echo "Wrote frontend/packages/api-client/openapi.json"

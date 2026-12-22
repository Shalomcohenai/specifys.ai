'use strict';

/**
 * Build the ready-to-copy 1-file GitHub Action YAML for Specifys drift/PR sync.
 * @param {{ specId?: string, apiBaseUrl?: string }} [opts]
 * @returns {string}
 */
function buildGithubActionTemplate(opts = {}) {
  const specIdExpr = opts.specId || '${{ vars.SPECIFYS_SPEC_ID }}';
  const apiBase =
    opts.apiBaseUrl ||
    process.env.SPECIFYS_API_BASE_URL ||
    'https://api.specifys.ai';

  // NOTE: YAML below uses GitHub Actions expressions. Keep escapes intentional.
  return `# Specifys Drift Check — optional 1-file GitHub Action (S3-WP4)
# Copy to: .github/workflows/specifys-drift-check.yml
#
# Required repository secrets / variables:
#   secrets.SPECIFYS_TOKEN  — scoped IDE token with github:sync (spfy_cp_...)
#   vars.SPECIFYS_SPEC_ID   — Specifys specification ID
#
# Zero GitHub App lock-in: plain HTTPS POST of PR metadata to Specifys.

name: Specifys Drift Check

on:
  pull_request:
    types: [opened, synchronize, reopened, closed, edited]

permissions:
  contents: read
  pull-requests: read

jobs:
  specifys-sync:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Sync PR metadata to Specifys
        env:
          SPECIFYS_TOKEN: \${{ secrets.SPECIFYS_TOKEN }}
          SPEC_ID: ${specIdExpr}
          API_BASE: ${apiBase}
          PR_NUMBER: \${{ github.event.pull_request.number }}
          PR_URL: \${{ github.event.pull_request.html_url }}
          PR_TITLE: \${{ github.event.pull_request.title }}
          PR_BODY: \${{ github.event.pull_request.body }}
          PR_STATE: \${{ github.event.pull_request.state }}
          PR_MERGED: \${{ github.event.pull_request.merged }}
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
          HEAD_SHA: \${{ github.event.pull_request.head.sha }}
        shell: bash
        run: |
          set -euo pipefail

          if [ -z "\${SPECIFYS_TOKEN:-}" ]; then
            echo "SPECIFYS_TOKEN secret is required" >&2
            exit 1
          fi
          if [ -z "\${SPEC_ID:-}" ]; then
            echo "SPECIFYS_SPEC_ID (or pre-filled spec id) is required" >&2
            exit 1
          fi

          if [ -n "\${BASE_SHA:-}" ] && [ -n "\${HEAD_SHA:-}" ]; then
            mapfile -t CHANGED < <(git diff --name-only "\$BASE_SHA" "\$HEAD_SHA" || true)
          else
            mapfile -t CHANGED < <(git diff --name-only HEAD~1 HEAD || true)
          fi

          CHANGED_JSON=$(printf '%s\\n' "\${CHANGED[@]-}" | python3 -c 'import json,sys; print(json.dumps([l.strip() for l in sys.stdin if l.strip()]))')
          MERGED=false
          if [ "\${PR_MERGED}" = "true" ]; then MERGED=true; fi

          PAYLOAD=$(SPEC_ID="\$SPEC_ID" PR_NUMBER="\$PR_NUMBER" PR_URL="\$PR_URL" PR_TITLE="\$PR_TITLE" PR_BODY="\$PR_BODY" PR_STATE="\$PR_STATE" MERGED="\$MERGED" CHANGED_JSON="\$CHANGED_JSON" python3 - <<'PY'
          import json, os
          print(json.dumps({
            "prNumber": int(os.environ.get("PR_NUMBER") or 0),
            "prUrl": os.environ.get("PR_URL") or None,
            "title": os.environ.get("PR_TITLE") or "",
            "body": os.environ.get("PR_BODY") or "",
            "changedFiles": json.loads(os.environ.get("CHANGED_JSON") or "[]"),
            "state": os.environ.get("PR_STATE") or None,
            "merged": (os.environ.get("MERGED") or "").lower() == "true",
          }))
          PY
          )

          curl -sS -f -X POST \\
            -H "Authorization: Bearer \${SPECIFYS_TOKEN}" \\
            -H "Content-Type: application/json" \\
            -H "Accept: application/json" \\
            --data "\${PAYLOAD}" \\
            "\${API_BASE}/api/v2/workspace/\${SPEC_ID}/github-sync"

          echo "Posted PR metadata to Specifys control plane for spec \${SPEC_ID}."
`;
}

/**
 * Static template under .github/workflows/templates/ — uses vars.SPECIFYS_SPEC_ID.
 */
function buildStaticWorkflowTemplateFile() {
  return buildGithubActionTemplate({
    specId: '${{ vars.SPECIFYS_SPEC_ID }}',
    apiBaseUrl: 'https://api.specifys.ai'
  });
}

module.exports = {
  buildGithubActionTemplate,
  buildStaticWorkflowTemplateFile
};

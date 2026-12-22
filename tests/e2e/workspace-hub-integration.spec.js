import { test, expect } from '@playwright/test';

/**
 * Sprint 2 Wave 2 — integrated Workspace Hub E2E (DOM-module harness).
 * Serves raw assets via python http.server (same as CI). Does not depend on
 * Firebase auth; stubs API + analytics.
 */

async function installWorkspaceHarness(page) {
  await page.setContent(`
    <div id="content">
      <div id="overview-content" class="tab-content">
        <div class="content-header"><h2>Overview</h2></div>
        <div id="overview-data">Overview body</div>
      </div>
      <div id="chat-content" class="tab-content hidden">
        <div id="chat-messages"></div>
        <textarea id="chat-input"></textarea>
        <button id="chat-send" type="button">Send</button>
      </div>
      <div id="export-content" class="tab-content hidden"></div>
    </div>
    <nav>
      <button id="overviewTab" class="side-menu-button">Overview</button>
      <button id="requirementsTab" class="side-menu-button" disabled>Requirements</button>
      <button id="tasksTab" class="side-menu-button" disabled>Tasks</button>
      <button id="historyTab" class="side-menu-button" disabled>History</button>
      <button id="chatTab" class="side-menu-button">Chat</button>
      <button id="architectureTab" class="side-menu-button">Architecture</button>
    </nav>
    <div id="workspace-template-gallery"></div>
  `);

  await page.evaluate(async () => {
    window.__telemetry = [];
    window.analyticsTracker = {
      trackWorkspaceTabViewed: async (tab, extra) => {
        window.__telemetry.push(['workspace_tab_viewed', tab, extra]);
      },
      trackRequirementEdited: async (id, extra) => {
        window.__telemetry.push(['requirement_edited', id, extra]);
      },
      trackInlineAiRefineApplied: async (target, extra) => {
        window.__telemetry.push(['inline_ai_refine_applied', target, extra]);
      },
      trackImpactPreviewViewed: async (extra) => {
        window.__telemetry.push(['impact_preview_viewed', extra]);
      },
      trackVersionRestored: async (id, extra) => {
        window.__telemetry.push(['version_restored', id, extra]);
      },
      trackChatApplyToSpecClicked: async (extra) => {
        window.__telemetry.push(['chat_apply_to_spec_clicked', extra]);
      },
      trackTaskChecked: async (id, extra) => {
        window.__telemetry.push(['task_checked', id, extra]);
      },
      trackTaskPromptCopied: async (id, extra) => {
        window.__telemetry.push(['task_prompt_copied', id, extra]);
      },
      trackAgentPackExported: async (fmt, extra) => {
        window.__telemetry.push(['agent_pack_exported', fmt, extra]);
      },
      trackShareLinkCreated: async (extra) => {
        window.__telemetry.push(['share_link_created', extra]);
      },
      trackTemplateExplored: async (id, extra) => {
        window.__telemetry.push(['template_explored', id, extra]);
      },
      trackTemplateCloned: async (id, extra) => {
        window.__telemetry.push(['template_cloned', id, extra]);
      }
    };

    window.showNotification = () => {};
    window.currentSpecData = {
      id: 'spec-e2e-1',
      title: 'Wave2 Spec',
      overview: {
        ideaSummary: 'E2E living workspace',
        coreFeaturesOverview: ['Inbox', 'Macros'],
        epics: [
          {
            name: 'Inbox',
            stories: [
              {
                title: 'View threads',
                description: 'See open threads',
                acceptanceCriteria: ['List renders']
              }
            ]
          }
        ]
      },
      publicShare: { enabled: false }
    };
    window.dataService = {
      getSpec: () => window.currentSpecData,
      on: () => {}
    };
    window.auth = {
      currentUser: { getIdToken: async () => 'fake-token', uid: 'u1', email: 't@example.com' }
    };
    window.getApiBaseUrl = () => '';
    window.__apiCalls = [];
    window.api = {
      post: async (url, body) => {
        window.__apiCalls.push({ url, body });
        if (String(url).includes('/impact-preview') || String(url).includes('/refine-section')) {
          return {
            preview: {
              summary: 'Local preview',
              impacts: [{ artifact: 'requirement', id: 'REQ-001', changeType: 'modify', detail: 'x' }],
              riskLevel: 'low',
              fallback: true
            },
            impactPreview: {
              summary: 'Local preview',
              impacts: [{ artifact: 'requirement', id: 'REQ-001', changeType: 'modify', detail: 'x' }],
              riskLevel: 'low',
              fallback: true
            },
            refined: { title: 'View threads (refined)', description: 'Refined copy' },
            fallback: true
          };
        }
        if (String(url).includes('/apply-chat-action')) {
          return {
            success: true,
            type: body?.action?.type || 'add_requirement',
            requirement: {
              id: 'req_chat_1',
              title: body?.action?.payload?.title || 'From chat',
              description: 'Applied'
            },
            version: { id: 'ver_1' }
          };
        }
        return { ok: true };
      }
    };

    window.fetch = async (url, options = {}) => {
      window.__apiCalls.push({ url: String(url), method: options.method || 'GET' });
      if (String(url).includes('/share') && (options.method || 'GET') === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            token: 'sharetok',
            url: '/pages/shared-spec.html?share=sharetok'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (String(url).includes('/share') && options.method === 'DELETE') {
        return new Response(JSON.stringify({ success: true, revoked: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    // Minimal tab switcher used by Workspace Hub
    window.showTab = (tabName) => {
      document.querySelectorAll('.tab-content').forEach((el) => el.classList.add('hidden'));
      const panel = document.getElementById(`${tabName}-content`);
      if (panel) panel.classList.remove('hidden');
      window.dispatchEvent(
        new CustomEvent('specViewerTabChange', { detail: { tabName } })
      );
    };

    const { attachWorkspaceHub } = await import(
      '/assets/js/features/spec-viewer/modules/workspace/WorkspaceHub.js'
    );
    const { attachWorkspaceIntegrations } = await import(
      '/assets/js/features/spec-viewer/modules/workspace/workspace-integrations.js'
    );
    const { mountWorkspaceTemplateGallery } = await import(
      '/assets/js/features/workspace/workspace-templates.js'
    );

    attachWorkspaceHub();
    attachWorkspaceIntegrations();
    mountWorkspaceTemplateGallery(document.getElementById('workspace-template-gallery'), {
      onClone: (payload) => {
        window.__lastClone = payload;
      }
    });
  });
}

test('workspace tabs navigation fires workspace_tab_viewed', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await installWorkspaceHarness(page);

  await page.click('[data-workspace-tab="requirements"]');
  await expect(page.locator('#requirements-content')).toBeVisible();
  await expect(page.locator('#requirements-data')).toContainText('REQ-001');

  await page.click('[data-workspace-tab="tasks"]');
  await expect(page.locator('#tasks-content')).toBeVisible();
  await expect(page.locator('#tasks-data')).toContainText('Copy Task Prompt');

  await page.click('[data-workspace-tab="history"]');
  await expect(page.locator('#history-content')).toBeVisible();

  const telemetry = await page.evaluate(() => window.__telemetry.map((t) => t[0]));
  expect(telemetry.filter((e) => e === 'workspace_tab_viewed').length).toBeGreaterThanOrEqual(3);
});

test('living requirement edit updates board and fires requirement_edited', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await installWorkspaceHarness(page);
  await page.click('[data-workspace-tab="requirements"]');

  // prompts: title, description, status, priority, criteria
  let promptStep = 0;
  page.on('dialog', async (dialog) => {
    const answers = [
      'Edited requirement title',
      'Edited description',
      'Approved',
      'High',
      'Criterion one'
    ];
    await dialog.accept(answers[promptStep] ?? '');
    promptStep += 1;
  });

  await page.click('[data-req-action="edit"]');
  await expect(page.locator('#requirements-data')).toContainText('Edited requirement title');

  const edited = await page.evaluate(() =>
    window.__telemetry.some((t) => t[0] === 'requirement_edited')
  );
  expect(edited).toBeTruthy();
});

test('change impact preview modal opens from Refine with AI', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await installWorkspaceHarness(page);
  await page.click('[data-workspace-tab="requirements"]');

  page.once('dialog', async (dialog) => {
    await dialog.accept('Clarify the wording');
  });
  await page.click('[data-req-action="refine"]');

  await expect(page.locator('#impactPreviewModal')).toBeVisible();
  await expect(page.locator('#impactPreviewModal')).toContainText('Change Impact Preview');

  const viewed = await page.evaluate(() =>
    window.__telemetry.some((t) => t[0] === 'impact_preview_viewed')
  );
  expect(viewed).toBeTruthy();

  await page.click('[data-impact-action="close"]');
  await expect(page.locator('#impactPreviewModal')).toHaveCount(0);
});

test('dev tasks check-off and copy prompt', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await installWorkspaceHarness(page);
  await page.evaluate(() => {
    // Ensure clipboard path cannot block telemetry in headless CI.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {}
      }
    });
  });
  await page.click('[data-workspace-tab="tasks"]');

  await page.locator('[data-task-action="toggle"]').first().check();
  const checked = await page.evaluate(() =>
    window.__telemetry.some((t) => t[0] === 'task_checked')
  );
  expect(checked).toBeTruthy();

  await page.locator('[data-task-action="copy-prompt"]').first().click();
  await expect.poll(async () =>
    page.evaluate(() => window.__telemetry.some((t) => t[0] === 'task_prompt_copied'))
  ).toBeTruthy();
});

test('export agent pack modal opens from workspace header hook', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await installWorkspaceHarness(page);

  await page.click('#workspaceExportAgentPackBtn');
  await expect(page.locator('.agent-pack-overlay')).toBeVisible();
  await expect(page.locator('.agent-pack-overlay')).toContainText('AGENTS.md');
  await expect(page.locator('.agent-pack-overlay')).toContainText('CLAUDE.md');
  await expect(page.locator('.agent-pack-overlay')).toContainText('PRD.md');
  await expect(page.locator('.agent-pack-overlay')).toContainText('tasks.md');
  await expect(page.locator('.agent-pack-overlay [data-action="download"]')).toBeVisible();
});

test('share modal opens from workspace header hook and enables link', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await installWorkspaceHarness(page);

  await page.click('#workspaceShareLinkBtn');
  await expect(page.locator('.share-link-overlay')).toBeVisible();
  await page.click('.share-link-overlay [data-action="enable"]');
  await expect(page.locator('.share-link-overlay [data-url]')).toHaveValue(/sharetok/);

  const created = await page.evaluate(() =>
    window.__telemetry.some((t) => t[0] === 'share_link_created')
  );
  expect(created).toBeTruthy();

  const shareCall = await page.evaluate(() =>
    window.__apiCalls.some((c) => String(c.url).includes('/api/specs/') && String(c.url).includes('/share'))
  );
  expect(shareCall).toBeTruthy();
});

test('template gallery explore live and clone', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/`);
  await installWorkspaceHarness(page);

  await expect(page.locator('[data-template-id="saas-mvp"]')).toBeVisible();
  await page.click('[data-swt-explore="saas-mvp"]');
  await expect(page.locator('.swt-modal:not([hidden])')).toBeVisible();
  const explored = await page.evaluate(() =>
    window.__telemetry.some((t) => t[0] === 'template_explored' && t[1] === 'saas-mvp')
  );
  expect(explored).toBeTruthy();

  await page.click('.swt-modal__close');
  await expect(page.locator('.swt-modal:not([hidden])')).toHaveCount(0);

  await page.locator('.swt-card[data-template-id="mobile-app"] [data-swt-clone="mobile-app"]').click();
  const cloned = await page.evaluate(() => ({
    telemetry: window.__telemetry.some((t) => t[0] === 'template_cloned' && t[1] === 'mobile-app'),
    payload: window.__lastClone?.templateId
  }));
  expect(cloned.telemetry).toBeTruthy();
  expect(cloned.payload).toBe('mobile-app');
});

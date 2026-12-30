import { test, expect } from '@playwright/test';

const SPEC_TEMPLATES = [
  'saas-crm',
  'habit-tracker-mobile',
  'ai-support-agent',
  'saas-mvp',
  'mobile-app',
  'ai-agent-tool'
];

test.describe('Visual polish — Workspace matrix + System Graph', () => {
  for (const width of [1440, 1280]) {
    test(`Traceability Matrix headers stay single-line with no scroll at ${width}px (all 6 templates)`, async ({
      page,
      baseURL
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${baseURL}/pages/workspace.html?demo=1`);
      await expect(page.getByTestId('mission-control')).toBeVisible();

      await expect(page.getByTestId('template-switcher')).toBeVisible();

      for (const id of SPEC_TEMPLATES) {
        await page.getByTestId('template-switcher-picker-toggle').click();
        await page.getByTestId(`template-${id}`).click();
        await expect(page.getByTestId(`template-${id}`)).toHaveClass(/is-active/);

        const wrap = page.locator('[data-testid="mission-control"] .ws-table-wrap').first();
        await expect(wrap).toBeVisible();

        const report = await page.evaluate(() => {
          const wrapEl = document.querySelector('[data-testid="mission-control"] .ws-table-wrap');
          const table = document.querySelector('[data-testid="traceability-matrix"]');
          if (!wrapEl || !table) return { missing: true };
          const headers = [...table.querySelectorAll('thead th')].map((th) => {
            const r = th.getBoundingClientRect();
            const cs = getComputedStyle(th);
            return {
              text: String(th.textContent || '').trim(),
              height: r.height,
              whiteSpace: cs.whiteSpace,
              overflowWrap: cs.overflowWrap,
              wordBreak: cs.wordBreak
            };
          });
          return {
            missing: false,
            scrollWidth: table.scrollWidth,
            clientWidth: wrapEl.clientWidth,
            wrapScrollWidth: wrapEl.scrollWidth,
            headers
          };
        });

        expect(report.missing, `matrix missing for ${id}`).toBeFalsy();
        expect(
          report.scrollWidth,
          `${id}@${width}: table.scrollWidth ${report.scrollWidth} > wrap.clientWidth ${report.clientWidth}`
        ).toBeLessThanOrEqual(report.clientWidth + 1);
        expect(
          report.wrapScrollWidth,
          `${id}@${width}: wrap scrollWidth ${report.wrapScrollWidth} > clientWidth ${report.clientWidth}`
        ).toBeLessThanOrEqual(report.clientWidth + 1);

        expect(report.headers.length).toBeGreaterThanOrEqual(4);
        for (const h of report.headers) {
          expect(h.whiteSpace, `${id} th "${h.text}" white-space`).toBe('nowrap');
          expect(h.height, `${id} th "${h.text}" mid-word/multi-line wrap (height ${h.height})`).toBeLessThanOrEqual(
            42
          );
        }
      }
    });
  }

  test('System Graph: labels above edges, opaque pills, no overlaps, no H-scroll at 1440px', async ({
    page,
    baseURL
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await expect(page.getByTestId('spec-v2-app')).toBeVisible();

    for (const id of SPEC_TEMPLATES) {
      await page.getByTestId('example-switcher-picker-toggle').click();
      await page.getByTestId(`example-${id}`).click();
      await expect(page.getByTestId('spec-id')).toHaveText(new RegExp(id));
      await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
      await expect(page.locator('.s2-arch-canvas')).toBeVisible();
      // Allow fitArchitectureCanvas ResizeObserver to apply.
      await page.waitForTimeout(50);

      const report = await page.evaluate(() => {
        const canvas = document.querySelector('.s2-arch-canvas');
        const svg = document.querySelector('.s2-arch-svg');
        if (!canvas || !svg) return { missing: true };

        const edgesLayer = svg.querySelector('g.s2-arch-edges');
        const labelsLayer = svg.querySelector('g.s2-arch-edge-labels');
        const edgePaths = [...svg.querySelectorAll('path.s2-arch-edge')];
        const labelBgs = [...svg.querySelectorAll('.s2-arch-edge-label-bg')];
        const labelTexts = [...svg.querySelectorAll('text.s2-arch-edge-label')];

        let layerOrderOk = false;
        if (edgesLayer && labelsLayer && edgesLayer.compareDocumentPosition) {
          // DOCUMENT_POSITION_FOLLOWING (4): labelsLayer follows edgesLayer
          layerOrderOk = (edgesLayer.compareDocumentPosition(labelsLayer) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        }

        const pathsOutsideLabels = edgePaths.every((p) => !labelsLayer?.contains(p));
        const labelsOutsideEdges = labelBgs.every((r) => !edgesLayer?.contains(r));

        const fills = labelBgs.map((r) => getComputedStyle(r).fill);
        const opaqueOk = fills.every(
          (f) =>
            f === 'rgb(255, 255, 255)' ||
            f === '#ffffff' ||
            f === '#FFFFFF' ||
            f === 'white'
        );

        const nodes = [...document.querySelectorAll('.s2-arch-node')].map((n) =>
          n.getBoundingClientRect()
        );
        const labels = labelBgs.map((n) => n.getBoundingClientRect());
        const labelVsNode = [];
        const labelVsLabel = [];
        for (let i = 0; i < labels.length; i += 1) {
          for (const node of nodes) {
            const a = labels[i];
            const overlap = !(
              a.right <= node.left ||
              a.left >= node.right ||
              a.bottom <= node.top ||
              a.top >= node.bottom
            );
            if (overlap) labelVsNode.push({ i });
          }
          for (let j = i + 1; j < labels.length; j += 1) {
            const a = labels[i];
            const b = labels[j];
            const overlap = !(
              a.right <= b.left ||
              a.left >= b.right ||
              a.bottom <= b.top ||
              a.top >= b.bottom
            );
            if (overlap) labelVsLabel.push({ i, j });
          }
        }

        return {
          missing: false,
          layerOrderOk,
          pathsOutsideLabels,
          labelsOutsideEdges,
          opaqueOk,
          fills,
          pathCount: edgePaths.length,
          labelCount: labelBgs.length,
          textCount: labelTexts.length,
          scrollWidth: canvas.scrollWidth,
          clientWidth: canvas.clientWidth,
          labelVsNode,
          labelVsLabel
        };
      });

      expect(report.missing, `${id} canvas missing`).toBeFalsy();
      expect(report.layerOrderOk, `${id} labels layer must follow edges layer`).toBe(true);
      expect(report.pathsOutsideLabels, `${id} paths leaked into labels layer`).toBe(true);
      expect(report.labelsOutsideEdges, `${id} labels leaked into edges layer`).toBe(true);
      expect(report.opaqueOk, `${id} label fill not opaque white: ${JSON.stringify(report.fills)}`).toBe(
        true
      );
      expect(report.labelCount).toBeGreaterThan(0);
      expect(report.textCount).toBe(report.labelCount);
      expect(report.labelVsNode, `${id} label↔node: ${JSON.stringify(report.labelVsNode)}`).toEqual([]);
      expect(report.labelVsLabel, `${id} label↔label: ${JSON.stringify(report.labelVsLabel)}`).toEqual(
        []
      );
      expect(
        report.scrollWidth,
        `${id} graph H-scroll: scrollWidth ${report.scrollWidth} > clientWidth ${report.clientWidth}`
      ).toBeLessThanOrEqual(report.clientWidth + 1);
    }
  });

  test('System Graph remains usable at 390px and 768px', async ({ page, baseURL }) => {
    // Below 768px: stacked phone layout with readable labels (≥12px).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
    const stack = page.getByTestId('architecture-phone-stack');
    await expect(stack).toBeVisible();
    await expect(page.locator('.s2-arch-canvas')).toBeHidden();
    const sizes = await stack.evaluate((el) =>
      [...el.querySelectorAll('.s2-arch-stack__label, .s2-arch-stack__edge-text')].map((n) =>
        Number.parseFloat(getComputedStyle(n).fontSize)
      )
    );
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.every((px) => px >= 12)).toBe(true);
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow390).toBe(false);

    // 768px and up: interactive canvas graph.
    await page.setViewportSize({ width: 768, height: 844 });
    await page.goto(`${baseURL}/pages/spec-v2.html?demo=1&id=saas-crm`);
    await page.getByRole('tab', { name: /How It Works & Integrations/i }).click();
    await expect(page.locator('.s2-arch-canvas')).toBeVisible();
    const box = await page.locator('.s2-arch-canvas').boundingBox();
    expect(box, 'canvas missing at 768').toBeTruthy();
    expect(box.width).toBeGreaterThan(200);
    await expect(page.locator('.s2-arch-node').first()).toBeVisible();
    await expect(page.locator('.s2-arch-edge-label-bg').first()).toBeVisible();
    const overflow768 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow768).toBe(false);
  });
});

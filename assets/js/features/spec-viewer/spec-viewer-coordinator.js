import { attachUiBridge } from './modules/UiController.js';
import { attachDiagramBridge } from './modules/DiagramManager.js';
import { injectSpecSeo } from './modules/SeoInjector.js';
import { SPEC_SCROLL_ORDER } from './modules/specScrollOrder.js';
import * as MockupService from './modules/MockupService.js';
import * as DataService from './modules/DataService.js';
import * as TabManager from './modules/TabManager.js';
import * as UiRenderer from './modules/UiRenderer.js';
import * as DiagramEngine from './modules/DiagramEngine.js';
import * as PromptEngine from './modules/PromptEngine.js';
import * as OverviewReadiness from './modules/overviewReadiness.js';
import { WORKSPACE_HEADER_HOOKS, WORKSPACE_PRIMARY_TABS } from './modules/workspace/WorkspaceState.js';
import * as WorkspaceHub from './modules/workspace/WorkspaceHub.js';

window.SPEC_SCROLL_ORDER = SPEC_SCROLL_ORDER;

window.dataService = DataService;
window.tabManager = TabManager;
window.uiRenderer = UiRenderer;
window.diagramEngine = DiagramEngine;
window.promptEngine = PromptEngine;
window.overviewReadiness = OverviewReadiness;
window.workspaceHub = WorkspaceHub.api;
window.WORKSPACE_HEADER_HOOKS = WORKSPACE_HEADER_HOOKS;
window.WORKSPACE_PRIMARY_TABS = WORKSPACE_PRIMARY_TABS;

// main.js (deferred classic) can render Overview before this module assigns uiRenderer.
// Re-render once so enriched sections (personas, epics) appear in the correct core-first order.
if (
  typeof window.displayOverview === 'function' &&
  window.currentSpecData &&
  window.currentSpecData.overview
) {
  try {
    window.displayOverview(window.currentSpecData.overview);
  } catch (e) {
    console.warn('[coordinator] overview re-render after uiRenderer load failed:', e);
  }
}

// Global bridge: TabManager.showTab for programmatic callers; nav clicks use delegation in spec-viewer-event-handlers.js.
window.addEventListener('load', () => {
  attachUiBridge(window);
  attachDiagramBridge(window);
  window.showTab = TabManager.showTab;
  TabManager.attach({ dataService: DataService });
  try {
    WorkspaceHub.attachWorkspaceHub();
  } catch (error) {
    console.warn('[coordinator] workspace hub attach failed', error);
  }
  window.generateMockupSpec = MockupService.generate;
  window.retryMockup = MockupService.retry;
  window.displayMockup = MockupService.display;
  window.switchMockupScreen = MockupService.switchScreen;
  window.prevMockupScreen = MockupService.prevScreen;
  window.nextMockupScreen = MockupService.nextScreen;
  window.setMockupDevice = MockupService.setDevice;
  window.loadMockupScreen = MockupService.loadScreen;
  window.viewMockupCode = MockupService.viewCode;
  window.createCodeModal = MockupService.createCodeModal;
  window.closeMockupCodeModal = MockupService.closeCodeModal;
  window.copyMockupCode = MockupService.copyCode;
  window.downloadMockup = MockupService.downloadCurrent;
  window.generateDiagrams = DiagramEngine.generateDiagrams;
  window.repairDiagram = DiagramEngine.repairDiagram;
  window.generateMindMap = DiagramEngine.generateMindMap;
  window.retryMindMap = DiagramEngine.retryMindMap;
  window.displayMindMap = DiagramEngine.displayMindMap;

  window.generatePrompts = PromptEngine.generatePrompts;
  window.generateTechnicalSpec = PromptEngine.generateTechnicalSpec;
  window.generateMarketSpec = PromptEngine.generateMarketSpec;
  window.generateDesignSpec = PromptEngine.generateDesignSpec;
  window.retryTechnical = PromptEngine.retryTechnical;
  window.retryMarket = PromptEngine.retryMarket;
  window.retryDesign = PromptEngine.retryDesign;

  DiagramEngine.attach({ dataService: DataService });
  if (window.currentSpecData) injectSpecSeo(window.currentSpecData);

  let seoInterval = null;
  seoInterval = setInterval(() => {
    if (window.currentSpecData) {
      injectSpecSeo(window.currentSpecData);
      clearInterval(seoInterval);
    }
  }, 1000);
});

window.addEventListener('beforeunload', () => {
  TabManager.teardown();
  DiagramEngine.teardown();
});

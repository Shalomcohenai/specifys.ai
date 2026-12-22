/**
 * Specifys.ai control-plane-ai barrel (Sprint 3 Wave 1 — Workstream C).
 *
 * Greenfield AI modules for drift detection, proposal impact evaluation, and
 * agent prompt compilation. Wave 2 wires these into server routes — do not
 * import from legacy control-plane services here.
 */

'use strict';

const responsesClient = require('./responses-client');
const driftDetector = require('./drift-detector');
const agentPromptCompiler = require('./agent-prompt-compiler');
const proposalImpactEvaluator = require('./proposal-impact-evaluator');

module.exports = {
  // Shared Responses API helper
  createStructuredJson: responsesClient.createStructuredJson,
  extractResponseText: responsesClient.extractResponseText,
  parseJsonLoose: responsesClient.parseJsonLoose,
  isOffline: responsesClient.isOffline,

  // Drift detector
  detectDrift: driftDetector.detectDrift,
  detectDriftHeuristic: driftDetector.detectDriftHeuristic,
  SEVERITIES: driftDetector.SEVERITIES,
  DRIFT_TYPES: driftDetector.DRIFT_TYPES,

  // Agent prompt compiler
  compileAgentPrompt: agentPromptCompiler.compileAgentPrompt,
  compileAgentPromptSync: agentPromptCompiler.compileAgentPromptSync,
  estimateTokens: agentPromptCompiler.estimateTokens,
  CODING_TOOLS: agentPromptCompiler.CODING_TOOLS,

  // Proposal impact evaluator
  evaluateProposalImpact: proposalImpactEvaluator.evaluateProposalImpact,
  evaluateProposalImpactHeuristic: proposalImpactEvaluator.evaluateProposalImpactHeuristic,
  RISK_LEVELS: proposalImpactEvaluator.RISK_LEVELS,
  RECOMMENDATIONS: proposalImpactEvaluator.RECOMMENDATIONS
};

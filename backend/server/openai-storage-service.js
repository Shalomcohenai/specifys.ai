const FormData = require('form-data');
const { logger } = require('./logger');
const { applySpecCompletionLimits, DEFAULT_TIMEOUT_MS } = require('./spec-generation-call-options');
const { resolveChatModel } = require('./openai-model-config');
const { SPEC_CHAT_INSTRUCTIONS } = require('./spec-chat-prompts');

/**
 * Chat/Brain Dump no longer use the sunset Assistants API (threads/runs).
 * Spec context is a Vector Store + file_search on the Responses API;
 * multi-turn state uses Conversations (API-compatible threadId field).
 * The legacy `assistantId` field in HTTP contracts now carries a vector_store id (vs_...).
 */
class OpenAIStorageService {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.baseURL = 'https://api.openai.com/v1';
    // Use built-in fetch for Node.js 18+ or fallback to node-fetch
    if (typeof globalThis.fetch === 'function') {
      this.fetch = globalThis.fetch;
    } else {
      // Will use dynamic import when needed for older Node versions
      this.fetch = null;
    }
  }

  /** @param {string} id */
  isVectorStoreId(id) {
    return typeof id === 'string' && id.startsWith('vs_');
  }

  /** @param {string} id */
  isLegacyAssistantId(id) {
    return typeof id === 'string' && id.startsWith('asst_');
  }

  /** @param {string} id */
  isConversationId(id) {
    return typeof id === 'string' && (id.startsWith('conv_') || id.startsWith('thread_'));
  }

  /**
   * Extract plain text from a Responses API payload.
   * @param {object} response
   * @returns {string}
   */
  extractResponseText(response) {
    if (!response || typeof response !== 'object') return '';
    if (typeof response.output_text === 'string' && response.output_text.trim()) {
      return response.output_text;
    }
    const parts = [];
    const output = Array.isArray(response.output) ? response.output : [];
    for (const item of output) {
      if (!item || item.type !== 'message') continue;
      const content = Array.isArray(item.content) ? item.content : [];
      for (const block of content) {
        if (!block) continue;
        if (block.type === 'output_text' && typeof block.text === 'string') {
          parts.push(block.text);
        } else if (typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
    }
    return parts.join('\n').trim();
  }

  /**
   * Build a synthetic "assistant-shaped" object so callers that still read
   * tool_resources / model / instructions keep working after Assistants sunset.
   * @param {string} vectorStoreId
   * @param {object} [vectorStore]
   */
  toChatResource(vectorStoreId, vectorStore = null) {
    return {
      id: vectorStoreId,
      object: 'chat.resource',
      name: vectorStore?.name || `Spec Vector Store - ${vectorStoreId}`,
      model: resolveChatModel(),
      instructions: SPEC_CHAT_INSTRUCTIONS,
      tools: [{ type: 'file_search' }],
      tool_resources: {
        file_search: {
          vector_store_ids: [vectorStoreId]
        }
      },
      temperature: 1.0,
      vector_store: vectorStore || null
    };
  }

  /**
   * Get fetch function - use built-in if available, otherwise dynamic import
   */
  async getFetch() {
    if (this.fetch) {
      return this.fetch;
    }
    return (await import('node-fetch')).default;
  }

  /**
   * Upload spec content to OpenAI Files API
   * @param {string} specId - Spec ID
   * @param {object} specData - Spec data object
   * @returns {Promise<string>} File ID from OpenAI
   */
  async uploadSpec(specId, specData) {
    const requestId = `upload-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();
    
    logger.debug({ requestId, specId }, '[openai-storage] uploadSpec - Starting');
    
    try {
      // Extract ONLY the relevant spec content (filter out metadata)
      const cleanedData = {
        specId: specId,
        title: specData.title || 'Untitled Spec',
        overview: specData.overview || null,
        technical: specData.technical || null,
        market: specData.market || null,
        design: specData.design || null
      };
      
      const content = JSON.stringify(cleanedData, null, 2);
      const contentLength = content.length;
      logger.debug({ requestId, specId, contentLength }, '[openai-storage] uploadSpec - Prepared cleaned data');
      
      const formData = new FormData();
      
      formData.append('file', Buffer.from(content), {
        filename: `spec-${specId}.json`,
        contentType: 'application/json'
      });
      formData.append('purpose', 'assistants');
      
      // Use node-fetch for FormData uploads (globalThis.fetch doesn't support form-data package properly)
      const uploadStart = Date.now();
      const nodeFetch = await import('node-fetch');
      const fetchFn = nodeFetch.default;
      const response = await fetchFn(`${this.baseURL}/files`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          ...formData.getHeaders()
        },
        body: formData
      });
      
      const uploadTime = Date.now() - uploadStart;
      logger.debug({ requestId, specId, uploadTime, status: response.status }, '[openai-storage] uploadSpec - Upload request completed');
      
      if (!response.ok) {
        let errorText;
        try {
          errorText = await response.text();
        } catch (textError) {
          errorText = `HTTP ${response.status}: ${response.statusText}`;
        }
        
        const totalTime = Date.now() - startTime;
        logger.error({ requestId, specId, status: response.status, error: errorText, duration: `${totalTime}ms` }, '[openai-storage] uploadSpec - Failed');
        throw new Error(`OpenAI upload failed: ${errorText}`);
      }
      
      const result = await response.json();
      
      const totalTime = Date.now() - startTime;
      logger.info({ requestId, specId, fileId: result.id, duration: `${totalTime}ms` }, '[openai-storage] uploadSpec - Success');

      return result.id;
    } catch (error) {
      const totalTime = Date.now() - startTime;
      logger.error({ requestId, specId, error: { message: error.message, stack: error.stack, name: error.name }, duration: `${totalTime}ms` }, '[openai-storage] uploadSpec - Error');
      throw error;
    }
  }

  /**
   * Helper method to get fetch and use it
   * @private
   */
  async _fetch(url, options) {
    const fetch = await this.getFetch();
    return fetch(url, options);
  }

  /**
   * Delete a file from OpenAI
   * @param {string} fileId - OpenAI File ID
   * @returns {Promise<boolean>} Success status
   */
  async deleteFile(fileId) {
    try {
      const response = await this._fetch(`${this.baseURL}/files/${fileId}`, {
        method: 'DELETE',
        headers: { 
          'Authorization': `Bearer ${this.apiKey}` 
        }
      });
      return response.ok;
    } catch (error) {

      return false;
    }
  }

  /**
   * Get file information from OpenAI
   * @param {string} fileId - OpenAI File ID
   * @returns {Promise<object>} File information
   */
  async getFileInfo(fileId) {
    try {
      const response = await this._fetch(`${this.baseURL}/files/${fileId}`, {
        headers: { 
          'Authorization': `Bearer ${this.apiKey}` 
        }
      });
      
      if (!response.ok) {
        throw new Error(`Failed to get file info: ${response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {

      throw error;
    }
  }

  /**
   * List all files uploaded for assistants
   * @returns {Promise<Array>} Array of file objects
   */
  async listFiles() {
    try {
      const response = await this._fetch(`${this.baseURL}/files?purpose=assistants`, {
        headers: { 
          'Authorization': `Bearer ${this.apiKey}` 
        }
      });
      
      if (!response.ok) {
        throw new Error(`Failed to list files: ${response.statusText}`);
      }
      
      const data = await response.json();
      return data.data || [];
    } catch (error) {

      throw error;
    }
  }

  /**
   * Create a Vector Store for a spec (Responses API file_search).
   * Kept as createAssistant() for call-site compatibility; returned id is vs_...
   * @param {string} specId - Spec ID
   * @param {string} fileId - OpenAI File ID
   * @returns {Promise<object>} Chat resource shaped like a former Assistant
   */
  async createAssistant(specId, fileId) {
    return this.createSpecVectorStore(specId, fileId);
  }

  /**
   * Create a Vector Store containing the uploaded spec file.
   * @param {string} specId
   * @param {string} fileId
   * @returns {Promise<object>}
   */
  async createSpecVectorStore(specId, fileId) {
    const requestId = `create-vs-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();

    logger.debug({ requestId, specId, fileId }, '[openai-storage] createSpecVectorStore - Starting');

    try {
      const vectorStoreStart = Date.now();
      const fileSearchResponse = await this._fetch(`${this.baseURL}/vector_stores`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: `Spec Vector Store - ${specId}`,
          file_ids: [fileId]
        })
      });

      const vectorStoreTime = Date.now() - vectorStoreStart;
      logger.debug(
        { requestId, specId, vectorStoreTime, status: fileSearchResponse.status },
        '[openai-storage] createSpecVectorStore - Creation request completed'
      );

      if (!fileSearchResponse.ok) {
        let errorText;
        try {
          errorText = await fileSearchResponse.text();
        } catch (textError) {
          errorText = `HTTP ${fileSearchResponse.status}: ${fileSearchResponse.statusText}`;
        }
        const totalTime = Date.now() - startTime;
        logger.error(
          { requestId, specId, status: fileSearchResponse.status, error: errorText, duration: `${totalTime}ms` },
          '[openai-storage] createSpecVectorStore - Failed'
        );
        throw new Error(`Failed to create vector store: ${errorText}`);
      }

      const vectorStore = await fileSearchResponse.json();
      const waitStart = Date.now();
      const isReady = await this.waitForVectorStoreReady(vectorStore.id);
      const waitTime = Date.now() - waitStart;

      if (!isReady) {
        logger.warn({ requestId, specId, waitTime }, '[openai-storage] createSpecVectorStore - Vector store not ready after waiting, continuing');
      } else {
        logger.debug({ requestId, specId, waitTime }, '[openai-storage] createSpecVectorStore - Vector store is ready');
      }

      const chatResource = this.toChatResource(vectorStore.id, vectorStore);
      const totalTime = Date.now() - startTime;
      logger.info(
        { requestId, specId, vectorStoreId: vectorStore.id, duration: `${totalTime}ms` },
        '[openai-storage] createSpecVectorStore - Success'
      );
      return chatResource;
    } catch (error) {
      const totalTime = Date.now() - startTime;
      logger.error(
        { requestId, specId, error: { message: error.message, stack: error.stack, name: error.name }, duration: `${totalTime}ms` },
        '[openai-storage] createSpecVectorStore - Error'
      );
      throw error;
    }
  }

  /**
   * Wait for vector store to be ready
   * @param {string} vectorStoreId - Vector Store ID
   * @param {number} maxAttempts - Maximum attempts to check
   * @returns {Promise<boolean>} True if ready, false if timeout
   */
  async waitForVectorStoreReady(vectorStoreId, maxAttempts = 30) {

    
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const response = await this._fetch(`${this.baseURL}/vector_stores/${vectorStoreId}`, {
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          }
        });
        
        if (!response.ok) {

          return false;
        }
        
        const vectorStore = await response.json();
        
        if (vectorStore.status === 'completed') {

          return true;
        }
        
        if (vectorStore.status === 'failed') {

          return false;
        }
        
        // Wait before next check
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {

        return false;
      }
    }
    

    return false;
  }

  /**
   * Create a Conversation for chat (API-compatible replacement for Assistants Threads).
   * Callers still treat the returned `.id` as threadId in HTTP contracts.
   * @returns {Promise<{id: string, object?: string}>}
   */
  async createThread() {
    return this.createConversation();
  }

  /**
   * Create an OpenAI Conversation for multi-turn Responses API chat.
   * @param {object} [metadata]
   * @returns {Promise<{id: string}>}
   */
  async createConversation(metadata = undefined) {
    try {
      const body = {};
      if (metadata && typeof metadata === 'object') {
        body.metadata = metadata;
      }

      const response = await this._fetch(`${this.baseURL}/conversations`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to create conversation: ${errorText}`);
      }

      const conversation = await response.json();
      return { id: conversation.id, object: conversation.object || 'conversation' };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Run spec generation via Chat Completions + structured outputs (same json_schema as Assistants runs).
   * Avoids Threads API and optional Assistants reads: pass `{ mode: 'direct', model, instructions }` for restricted keys.
   * @param {string} _threadId - Unused (legacy correlation id)
   * @param {{ mode: 'assistant', assistantId: string } | { mode: 'direct', model: string, instructions: string }} target - Assistant ref or direct model
   * @param {string} userMessage - User message content
   * @param {object} [responseFormat] - Optional OpenAI response_format (e.g. { type: 'json_schema', json_schema: { name, strict: true, schema } })
   * @param {{ maxCompletionTokens?: number, reasoningEffort?: string, timeoutMs?: number }} [callOptions]
   * @returns {Promise<string>} Model response text (JSON string for strict schema stages)
   */
  async runSpecGeneration(_threadId, target, userMessage, responseFormat, callOptions = {}) {
    let model;
    let systemPrompt;
    /** @type {number | null} */
    let assistantTemperature = null;

    if (target && target.mode === 'direct') {
      model = target.model;
      systemPrompt = target.instructions;
    } else if (target && target.mode === 'assistant' && target.assistantId) {
      const assistant = await this.getAssistant(target.assistantId);
      if (!assistant?.model) {
        throw new Error(`Assistant ${target.assistantId} has no model configured`);
      }
      model = assistant.model;
      systemPrompt = (assistant.instructions && String(assistant.instructions).trim())
        ? String(assistant.instructions).trim()
        : 'You generate application specification sections. Return only valid JSON matching the structure requested in the user message. No markdown, no explanation.';
      if (typeof assistant.temperature === 'number' && !Number.isNaN(assistant.temperature)) {
        assistantTemperature = assistant.temperature;
      }
    } else {
      throw new Error('runSpecGeneration: invalid target (expected { mode: assistant|direct, ... })');
    }
    const body = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
      ]
    };

    if (responseFormat) {
      body.response_format = responseFormat;
    }

    applySpecCompletionLimits(body, model, callOptions);
    if (body.max_tokens != null && assistantTemperature !== null) {
      body.temperature = assistantTemperature;
    }

    const timeoutMs = callOptions.timeoutMs || DEFAULT_TIMEOUT_MS;
    const maxAttempts = 3;
    const started = Date.now();
    let chatResponse = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        chatResponse = await this._fetch(`${this.baseURL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body),
          signal: controller.signal
        });
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new Error(`Chat completions timed out after ${timeoutMs}ms`);
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }

      const retryable = chatResponse.status === 429
        || chatResponse.status === 500
        || chatResponse.status === 502
        || chatResponse.status === 503
        || chatResponse.status === 504;
      if (chatResponse.ok || !retryable || attempt === maxAttempts) break;

      const retryAfterHeader = chatResponse.headers?.get?.('retry-after');
      const retryAfterSec = Number(retryAfterHeader);
      const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(retryAfterSec * 1000, 20000)
        : 1000 * attempt;
      logger.warn(
        { attempt, status: chatResponse.status, waitMs, model },
        '[openai-storage] retrying spec generation'
      );
      await chatResponse.text().catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    if (!chatResponse.ok) {
      const errorText = await chatResponse.text();
      let parsed;
      try {
        parsed = JSON.parse(errorText);
      } catch (_) {}
      const errObj = parsed?.error;
      const missingScope =
        errObj?.code === 'missing_scope' ||
        /Missing scopes:\s*model\.request/i.test(errObj?.message || '') ||
        /insufficient permissions.*model\.request/i.test(errObj?.message || '');
      if (missingScope) {
        throw new Error(
          'OpenAI API key cannot run chat completions (missing model.request scope). ' +
            'In the OpenAI dashboard, edit the API key and enable model.request, or set OPENAI_SPEC_API_KEY to a key that has model.request for spec generation only. ' +
            `Original: ${errorText}`
        );
      }
      const { classifyOpenAIError } = require('./openai-error-utils');
      const classified = classifyOpenAIError(errorText);
      if (classified.userMessage) {
        const err = new Error(classified.userMessage);
        err.code = classified.code;
        err.providerStatus = chatResponse.status;
        err.providerBody = errorText;
        throw err;
      }
      throw new Error(`Chat completions failed: ${errorText}`);
    }

    const chatData = await chatResponse.json();
    const msg = chatData.choices?.[0]?.message;
    if (msg?.refusal) {
      throw new Error(`Model refused: ${msg.refusal}`);
    }
    const content = msg?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('No assistant response content from chat completions');
    }
    logger.info({
      model,
      durationMs: Date.now() - started,
      reasoningEffort: body.reasoning_effort || null,
      maxCompletionTokens: body.max_completion_tokens || body.max_tokens || null,
      promptChars: typeof userMessage === 'string' ? userMessage.length : 0,
      outputChars: content.length,
      promptTokens: chatData.usage?.prompt_tokens,
      completionTokens: chatData.usage?.completion_tokens,
      finishReason: chatData.choices?.[0]?.finish_reason || null
    }, '[openai-storage] spec generation call completed');
    return content;
  }

  /**
   * Get assistant details
   * @param {string} assistantId - Assistant ID
   * @returns {Promise<object>} Assistant object
   */
  async getAssistant(assistantId) {
    if (this.isLegacyAssistantId(assistantId)) {
      const err = new Error(
        `Legacy Assistants API id ${assistantId} is no longer valid after the Aug 26, 2026 sunset. Recreate the chat resource (vector store).`
      );
      err.isCorruptedAssistant = true;
      err.assistantId = assistantId;
      throw err;
    }

    if (!this.isVectorStoreId(assistantId)) {
      throw new Error(`Invalid chat resource id: ${assistantId}`);
    }

    const vectorStore = await this.getVectorStore(assistantId);
    return this.toChatResource(assistantId, vectorStore);
  }

  /**
   * Ensure the chat resource (vector store id) is ready.
   * Legacy asst_* ids are rejected so callers recreate via createSpecVectorStore.
   * @param {string} assistantId - Vector store ID (compat field name)
   * @param {string} fileId - File ID (used only when recreating)
   * @returns {Promise<object>} Chat resource object
   */
  async ensureAssistantHasVectorStore(assistantId, fileId) {
    const requestId = `ensure-vector-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();

    logger.debug({ requestId, assistantId, fileId }, '[openai-storage] ensureAssistantHasVectorStore - Starting');

    if (this.isLegacyAssistantId(assistantId)) {
      const err = new Error(
        `Legacy Assistants API id ${assistantId} cannot be repaired after sunset. Recreate vector store.`
      );
      err.isCorruptedAssistant = true;
      err.assistantId = assistantId;
      throw err;
    }

    if (!this.isVectorStoreId(assistantId)) {
      logger.info({ requestId, fileId }, '[openai-storage] ensureAssistantHasVectorStore - Creating new vector store');
      return this.createSpecVectorStore(`ensure-${Date.now()}`, fileId);
    }

    const isReady = await this.waitForVectorStoreReady(assistantId, 30);
    if (!isReady) {
      logger.warn({ requestId, assistantId }, '[openai-storage] ensureAssistantHasVectorStore - Vector store not ready, continuing');
    }

    const resource = await this.getAssistant(assistantId);
    logger.info(
      { requestId, vectorStoreId: assistantId, duration: `${Date.now() - startTime}ms` },
      '[openai-storage] ensureAssistantHasVectorStore - Ready'
    );
    return resource;
  }

  /**
   * Delete a chat resource (vector store). Legacy asst_* deletes are no-ops (API gone).
   * @param {string} assistantId - Vector store ID or legacy assistant id
   * @returns {Promise<boolean>} Success status
   */
  async deleteAssistant(assistantId) {
    try {
      if (this.isLegacyAssistantId(assistantId)) {
        logger.info({ assistantId }, '[openai-storage] deleteAssistant - Skipping legacy asst_* (Assistants API sunset)');
        return true;
      }
      if (!this.isVectorStoreId(assistantId)) {
        return false;
      }
      const response = await this._fetch(`${this.baseURL}/vector_stores/${assistantId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        }
      });
      return response.ok;
    } catch (error) {
      return false;
    }
  }

  /**
   * Generate diagrams for a specification using Assistant API
   * @param {string} specId - Spec ID
   * @param {string} assistantId - Assistant ID that has access to spec file
   * @returns {Promise<Array>} Array of diagram objects
   */
  async generateDiagrams(specId, assistantId) {
    const requestId = `generate-diagrams-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();
    
    console.log(`[${requestId}] ===== generateDiagrams START =====`);
    console.log(`[${requestId}] Timestamp: ${new Date().toISOString()}`);
    console.log(`[${requestId}] Spec ID: ${specId}`);
    console.log(`[${requestId}] Assistant ID: ${assistantId}`);
    
    try {

      
      // Create the diagrams prompt
      const prompt = `Return ONLY valid JSON (no text/markdown). Top-level key MUST be diagrams. If a value is unknown, return an empty array/object—never omit required keys.

Generate 7 Mermaid diagrams based on the technical specification in the provided file. Return JSON with diagrams key containing an array of 7 diagram objects, each with:

{
  "diagrams": [
    {
      "id": "user_flow",
      "type": "flowchart",
      "title": "User Flow Diagram",
      "description": "User journey through application screens and actions",
      "mermaidCode": "Valid Mermaid flowchart syntax",
      "status": "success"
    },
    {
      "id": "system_architecture",
      "type": "graph",
      "title": "System Architecture Diagram",
      "description": "Overall system structure, layers, servers, APIs, and communication",
      "mermaidCode": "Valid Mermaid graph syntax",
      "status": "success"
    },
    {
      "id": "information_architecture",
      "type": "graph",
      "title": "Information System Architecture Diagram",
      "description": "Information system including IO processes, integrations, and interfaces",
      "mermaidCode": "Valid Mermaid graph syntax",
      "status": "success"
    },
    {
      "id": "data_schema",
      "type": "erDiagram",
      "title": "Data Schema Diagram (ERD)",
      "description": "Conceptual-level Entity Relationship Diagram showing main entities, key relationships, and primary/foreign keys. Focus on entity structure and relationships - NOT all field details. This is a high-level conceptual view.",
      "mermaidCode": "Valid Mermaid erDiagram syntax",
      "status": "success"
    },
    {
      "id": "database_schema",
      "type": "erDiagram",
      "title": "Database Schema Diagram",
      "description": "Implementation-level database schema showing ALL tables, ALL fields with data types, constraints, indexes, and relationships. This is a complete technical database implementation view with full details.",
      "mermaidCode": "Valid Mermaid erDiagram syntax with all entities and their attributes",
      "status": "success"
    },
    {
      "id": "sequence",
      "type": "sequenceDiagram",
      "title": "Sequence Diagram",
      "description": "Sequence of actions for specific events (login, purchase, etc.)",
      "mermaidCode": "Valid Mermaid sequenceDiagram syntax",
      "status": "success"
    },
    {
      "id": "frontend_components",
      "type": "graph",
      "title": "Component Diagram (Frontend)",
      "description": "Structure of main UI components, modules, and their relationships",
      "mermaidCode": "Valid Mermaid graph syntax",
      "status": "success"
    }
  ]
}

CRITICAL REQUIREMENTS FOR ERD DIAGRAMS (data_schema AND database_schema):
- ABSOLUTELY CRITICAL: ERD syntax MUST be exactly correct
- CORRECT format for erDiagram:
  erDiagram
      ENTITY1 {
          int id PK
          string name
          string email
      }
      ENTITY2 {
          int id PK
          string title
          int entity1Id FK
          date createdAt
      }
      ENTITY1 ||--o{ ENTITY2 : "has"
- NEVER write: USERS {id} ||--o{ TASKS {projectId} : belongs_to
- CORRECT: First define entity attributes, THEN relationships
- Relationships must ONLY show entity names separated by relationship symbols
- NEVER put field names like {id} or {projectId} inside relationship lines
- Define ALL entity attributes inside curly braces BEFORE writing any relationships
- Relationship format: ENTITY1 ||--o{ ENTITY2 : "label"

CRITICAL DIFFERENCE BETWEEN data_schema AND database_schema:

1. data_schema (Data Schema Diagram / Conceptual ERD):
   - PURPOSE: High-level conceptual view of the data model
   - FOCUS: Main entities, key relationships, primary/foreign keys
   - LEVEL: Conceptual - shows WHAT entities exist and HOW they relate
   - DETAIL LEVEL: Only include essential fields that define the entity identity and key relationships
   - EXAMPLE: User entity might show: id PK, email, role (key fields only)
   - DO NOT include: All optional fields, detailed constraints, indexes, technical implementation details
   - This diagram answers: "What are the main data entities and how do they connect?"

2. database_schema (Database Schema Diagram / Implementation ERD):
   - PURPOSE: Complete technical implementation view of the database
   - FOCUS: ALL tables, ALL fields, data types, constraints, indexes
   - LEVEL: Implementation - shows HOW data is actually stored
   - DETAIL LEVEL: Include EVERY field with data types, nullability, defaults, constraints
   - EXAMPLE: User entity shows: id PK, email VARCHAR(255) NOT NULL, password_hash VARCHAR(255) NOT NULL, role VARCHAR(50), created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP, INDEX idx_email, etc.
   - DO include: All fields, data types, primary keys, foreign keys, unique constraints, indexes, default values, nullability
   - This diagram answers: "What is the exact database structure that will be implemented?"

CRITICAL REQUIREMENTS FOR data_schema DIAGRAM:
- Show only MAIN entities from the technical specification
- Include only KEY fields (primary keys, foreign keys, essential identifying fields)
- Focus on entity relationships and structure
- Do NOT include all optional fields, technical constraints, or implementation details
- This is a conceptual diagram for understanding the data model at a high level

CRITICAL REQUIREMENTS FOR database_schema DIAGRAM:
- database_schema MUST include ALL entities/tables from the technical specification
- MUST show ALL fields with their exact data types for each entity
- MUST accurately represent databaseSchema.tables or databaseSchema.tablesSupplement (or erDiagramMermaid) from the technical specification
- MUST include all relationships between entities
- MUST include all constraints (PK, FK, UNIQUE, NOT NULL, etc.)
- This diagram should be based on the database schema fields in the technical specification
- Use the detailed table information to create a complete technical ERD

CRITICAL REQUIREMENTS FOR ALL DIAGRAMS:
- All mermaidCode must be valid Mermaid syntax
- Use proper node IDs and labels
- Include appropriate styling and formatting
- Ensure diagrams are comprehensive and detailed
- Each diagram should be self-contained and meaningful
- database_schema diagram must match the actual database schema from the technical specification
- Base diagrams on the specification content in the provided file
- Use the technical and overview sections to understand the application structure`;

      // Use Assistant API with thread (with retry logic)
      let thread;
      let response;
      const maxRetries = 3;
      let retryCount = 0;
      
      console.log(`[${requestId}] 📤 Starting diagram generation with retry logic (max ${maxRetries} retries)`);
      
      // Verify assistant is ready before starting (using verifyAssistantReady function)
      console.log(`[${requestId}] 📤 Pre-flight check: Verifying assistant is ready`);
      const preVerifyStart = Date.now();
      const preVerification = await this.verifyAssistantReady(assistantId, 10);
      const preVerifyTime = Date.now() - preVerifyStart;
      console.log(`[${requestId}] ⏱️  Pre-flight verification took ${preVerifyTime}ms`);
      
      if (!preVerification.ready) {
        console.error(`[${requestId}] ❌ Assistant is not ready before diagram generation: ${preVerification.error}`);
        throw new Error(`Assistant ${assistantId} is not ready: ${preVerification.error}`);
      }
      
      console.log(`[${requestId}] ✅ Assistant verified ready before diagram generation`);
      
      while (retryCount < maxRetries) {
        try {
          console.log(`[${requestId}] 🔄 Attempt ${retryCount + 1}/${maxRetries}`);
          
          console.log(`[${requestId}] 📤 Step 1: Creating thread`);
          const threadStart = Date.now();
          thread = await this.createThread();
          const threadTime = Date.now() - threadStart;
          console.log(`[${requestId}] ⏱️  Thread creation took ${threadTime}ms`);
          console.log(`[${requestId}] ✅ Thread created: ${thread.id}`);

          
          // Send message using Assistant
          console.log(`[${requestId}] 📤 Step 2: Sending message to assistant`);
          console.log(`[${requestId}] Prompt length: ${prompt.length} characters`);
          const messageStart = Date.now();
          response = await this.sendMessage(thread.id, assistantId, prompt);
          const messageTime = Date.now() - messageStart;
          console.log(`[${requestId}] ⏱️  Message sending took ${messageTime}ms`);
          console.log(`[${requestId}] ✅ Response received, length: ${response?.length || 0} characters`);

          
          // Success - break out of retry loop
          console.log(`[${requestId}] ✅ Diagram generation successful on attempt ${retryCount + 1}`);
          break;
        } catch (error) {
          retryCount++;
          console.error(`[${requestId}] ❌ Attempt ${retryCount} failed:`, {
            message: error.message,
            name: error.name,
            isCorruptedAssistant: error.isCorruptedAssistant
          });
          
          const isServerError = error.message && (
            error.message.includes('server_error') || 
            error.message.includes('rate_limit') ||
            error.message.includes('timeout')
          );
          
          // Preserve corrupted assistant flag if present
          if (error.isCorruptedAssistant) {
            console.error(`[${requestId}] ❌ Assistant is corrupted, not retrying`);
            // Don't retry if assistant is corrupted - let caller handle recreation
            throw error;
          }
          
          if (retryCount >= maxRetries || !isServerError) {
            console.error(`[${requestId}] ❌ Not retrying (retryCount=${retryCount}, maxRetries=${maxRetries}, isServerError=${isServerError})`);
            // If it's not a retryable error or we've exhausted retries, throw
            throw error;
          }
          
          const backoffTime = 1000 * retryCount;
          console.log(`[${requestId}] ⏳ Waiting ${backoffTime}ms before retry (exponential backoff)`);
          // Wait before retry (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, backoffTime));
        }
      }

      // Parse JSON response robustly
      console.log(`[${requestId}] 📤 Step 3: Parsing JSON response`);
      const parseStart = Date.now();
      let parsed;
      try {
        parsed = JSON.parse(response);
        const parseTime = Date.now() - parseStart;
        console.log(`[${requestId}] ⏱️  JSON parsing took ${parseTime}ms`);
        console.log(`[${requestId}] ✅ Successfully parsed JSON`);
      } catch (e) {
        console.warn(`[${requestId}] ⚠️  Direct JSON parse failed, trying fallback:`, e.message);

        // Fallback: try to extract JSON if model returned fenced code
        const jsonMatch = response.match(/```json\s*([\s\S]*?)\s*```/) || response.match(/```\s*([\s\S]*?)\s*```/);
        if (jsonMatch) {
          console.log(`[${requestId}] ✅ Found JSON in code block, parsing...`);
          parsed = JSON.parse(jsonMatch[1]);
          const parseTime = Date.now() - parseStart;
          console.log(`[${requestId}] ⏱️  Fallback JSON parsing took ${parseTime}ms`);
        } else {
          const snippet = response.slice(0, 200);
          console.error(`[${requestId}] ❌ Failed to parse diagrams JSON. Preview:`, snippet);
          throw new Error(`Failed to parse diagrams JSON. Preview: ${snippet}`);
        }
      }

      if (parsed && Array.isArray(parsed.diagrams)) {
        console.log(`[${requestId}] ✅ Diagrams array found, count: ${parsed.diagrams.length}`);
        const totalTime = Date.now() - startTime;
        console.log(`[${requestId}] ✅ generateDiagrams SUCCESS (${totalTime}ms total)`);
        console.log(`[${requestId}] ===== generateDiagrams COMPLETE =====`);

        return parsed.diagrams;
      }

      console.error(`[${requestId}] ❌ Invalid diagrams structure:`, {
        hasParsed: !!parsed,
        hasDiagrams: !!(parsed && parsed.diagrams),
        isArray: !!(parsed && Array.isArray(parsed.diagrams)),
        parsedKeys: parsed ? Object.keys(parsed) : []
      });
      throw new Error('Invalid diagrams structure returned from API (missing diagrams array)');
    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`[${requestId}] ❌ ERROR in generateDiagrams (${totalTime}ms):`, {
        message: error.message,
        stack: error.stack,
        name: error.name
      });
      console.error(`[${requestId}] ===== generateDiagrams ERROR =====`);
      throw error;
    }
  }

  /**
   * Repair a broken diagram using Assistant API
   * @param {string} specId - Spec ID
   * @param {string} assistantId - Assistant ID that has access to spec file
   * @param {string} brokenCode - Broken Mermaid code
   * @param {string} diagramTitle - Diagram title
   * @param {string} diagramType - Diagram type (flowchart, erDiagram, etc.)
   * @returns {Promise<string>} Repaired Mermaid code
   */
  async repairDiagram(specId, assistantId, brokenCode, diagramTitle, diagramType, errorMessage = '') {
    try {

      if (errorMessage) {

      }
      
      // Build error context if available
      const errorContext = errorMessage ? `
ERROR MESSAGE FROM MERMAID:
${errorMessage}

Pay special attention to the error message above - it tells you exactly what syntax issue needs to be fixed.` : '';
      
      const prompt = `You are a Mermaid diagram syntax expert. Fix broken Mermaid diagram code.

The following ${diagramType} Mermaid diagram is broken:

\`\`\`mermaid
${brokenCode}
\`\`\`

Title: ${diagramTitle}${errorContext}

CRITICAL REQUIREMENTS:
1. Fix all syntax errors${errorMessage ? ' (especially the error mentioned above)' : ''}
2. Ensure diagram accurately represents the specification content from the provided file
3. Return ONLY the corrected Mermaid code without any explanations, markdown formatting, or additional text
4. The diagram must be complete and renderable

CRITICAL DIFFERENCE BETWEEN DIAGRAM TYPES:
${diagramType === 'erDiagram' || diagramType.includes('schema') ? `
- For "data_schema" (Data Schema Diagram/ERD): Show conceptual level - main entities, key relationships, primary/foreign keys. Focus on entity structure and relationships, NOT all field details.
- For "database_schema" (Database Schema Diagram): Show implementation level - ALL tables with ALL fields, data types, constraints. Complete technical database schema representation.

ERD SYNTAX RULES (CRITICAL):
- CORRECT format: First define ALL entity attributes inside curly braces, THEN define relationships
- Entity definition: ENTITY_NAME { field1 type, field2 type PK, field3 type FK }
- Relationships: ENTITY1 ||--o{ ENTITY2 : "relationship label"
- NEVER put field names inside relationship lines
- Example CORRECT:
  erDiagram
      USER {
          int id PK
          string email
          string name
      }
      TASK {
          int id PK
          string title
          int userId FK
      }
      USER ||--o{ TASK : "has"
` : ''}

Return ONLY the corrected Mermaid code.`;

      // Use Assistant API with thread
      const thread = await this.createThread();

      
      // Send message using Assistant
      const response = await this.sendMessage(thread.id, assistantId, prompt);


      // Clean up the response (remove any markdown code blocks)
      let cleanedCode = response.trim();
      if (cleanedCode.startsWith('```mermaid')) {
        cleanedCode = cleanedCode.replace(/^```mermaid\s*/, '').replace(/\s*```$/, '');
      } else if (cleanedCode.startsWith('```')) {
        cleanedCode = cleanedCode.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }

      return cleanedCode;
    } catch (error) {

      throw error;
    }
  }

  /**
   * Send a chat message via the Responses API (Conversations + file_search).
   * @param {string} threadId - Conversation ID (HTTP contract still calls this threadId)
   * @param {string} assistantId - Vector store ID (HTTP contract still calls this assistantId)
   * @param {string} message - User message
   * @param {{ previousResponseId?: string, model?: string }} [options]
   * @returns {Promise<string|{response: string, responseId?: string, threadId?: string, assistantId?: string}>}
   */
  async sendMessage(threadId, assistantId, message, options = {}) {
    const requestId = `send-message-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();

    logger.debug(
      { requestId, threadId, assistantId, messageLength: message?.length || 0 },
      '[openai-storage] sendMessage (Responses) - Starting'
    );

    try {
      if (this.isLegacyAssistantId(assistantId)) {
        const err = new Error(
          `Legacy Assistants API id ${assistantId} is no longer valid. Recreate the chat resource (vector store).`
        );
        err.isCorruptedAssistant = true;
        err.assistantId = assistantId;
        throw err;
      }

      if (!this.isVectorStoreId(assistantId)) {
        throw new Error(`Invalid chat resource id (expected vs_*): ${assistantId}`);
      }

      // Legacy Assistants thread ids cannot be reused after sunset — mint a Conversation.
      let conversationId = threadId;
      if (!conversationId || String(conversationId).startsWith('thread_')) {
        const conversation = await this.createConversation();
        conversationId = conversation.id;
        logger.info(
          { requestId, oldThreadId: threadId, conversationId },
          '[openai-storage] sendMessage - Created new Conversation (legacy thread or missing id)'
        );
      }

      const verification = await this.verifyAssistantReady(assistantId, 10);
      if (!verification.ready) {
        throw new Error(`Chat resource ${assistantId} is not ready: ${verification.error}`);
      }

      const model = resolveChatModel(options.model);
      const instructions =
        (options.instructions && String(options.instructions).trim()) || SPEC_CHAT_INSTRUCTIONS;
      const body = {
        model,
        instructions,
        input: [{ role: 'user', content: message }],
        conversation: conversationId,
        tools: [
          {
            type: 'file_search',
            vector_store_ids: [assistantId]
          }
        ],
        store: true,
        include: ['file_search_call.results']
      };

      if (options.textFormat) {
        body.text = { format: options.textFormat };
      }

      if (options.previousResponseId) {
        // previous_response_id cannot be combined with conversation in some API versions;
        // prefer conversation for durable threads. Only set when no conversation.
        delete body.conversation;
        body.previous_response_id = options.previousResponseId;
      }

      const response = await this._fetch(`${this.baseURL}/responses`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Responses API failed: ${errorText}`);
      }

      const data = await response.json();
      const responseText = this.extractResponseText(data);
      if (!responseText) {
        throw new Error('No response text from Responses API');
      }

      logger.info(
        {
          requestId,
          conversationId,
          vectorStoreId: assistantId,
          responseId: data.id,
          model,
          duration: `${Date.now() - startTime}ms`,
          outputChars: responseText.length,
          inputTokens: data.usage?.input_tokens,
          outputTokens: data.usage?.output_tokens
        },
        '[openai-storage] sendMessage (Responses) - Success'
      );

      // Preserve string return for most callers; attach ids when object form is needed.
      // chat-routes checks response.response || response, so a plain string is fine.
      // When conversation was reminted, return object so routes can update threadId.
      if (conversationId !== threadId) {
        return {
          response: responseText,
          threadId: conversationId,
          assistantId,
          responseId: data.id
        };
      }

      return responseText;
    } catch (error) {
      logger.error(
        {
          requestId,
          error: { message: error.message, name: error.name, stack: error.stack },
          duration: `${Date.now() - startTime}ms`
        },
        '[openai-storage] sendMessage (Responses) - Error'
      );

      // Stateless Chat Completions fallback when Responses/file_search fails hard.
      if (
        error.message &&
        (error.message.includes('Responses API failed') ||
          error.message.includes('file_search') ||
          error.message.includes('Vector store'))
      ) {
        try {
          logger.warn({ requestId }, '[openai-storage] sendMessage - Falling back to Chat Completions');
          return await this.sendMessageWithChatCompletions(threadId, assistantId, message);
        } catch (fallbackError) {
          logger.error(
            { requestId, error: fallbackError.message },
            '[openai-storage] sendMessage - Chat Completions fallback failed'
          );
          throw error;
        }
      }

      throw error;
    }
  }

  /**
   * Get vector store information
   * @param {string} vectorStoreId - Vector Store ID
   * @returns {Promise<object>} Vector store object
   */
  async getVectorStore(vectorStoreId) {
    try {
        const response = await this._fetch(`${this.baseURL}/vector_stores/${vectorStoreId}`, {
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          }
        });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to get vector store: ${errorText}`);
      }

      return await response.json();
    } catch (error) {

      throw error;
    }
  }

  /**
   * Verify that a chat resource (vector store) is ready for Responses file_search.
   * @param {string} assistantId - Vector store ID
   * @param {number} maxWaitAttempts
   * @returns {Promise<{ready: boolean, error?: string, assistant?: object}>}
   */
  async verifyAssistantReady(assistantId, maxWaitAttempts = 10) {
    const requestId = `verify-ready-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    try {
      if (this.isLegacyAssistantId(assistantId)) {
        return {
          ready: false,
          error: `Legacy Assistants API id ${assistantId} is no longer valid after sunset`
        };
      }

      if (!this.isVectorStoreId(assistantId)) {
        return { ready: false, error: `Invalid chat resource id: ${assistantId}` };
      }

      const isReady = await this.waitForVectorStoreReady(assistantId, maxWaitAttempts);
      if (!isReady) {
        return { ready: false, error: `Vector store ${assistantId} is not ready` };
      }

      const assistant = this.toChatResource(assistantId);
      logger.debug({ requestId, assistantId }, '[openai-storage] verifyAssistantReady - Ready');
      return { ready: true, assistant };
    } catch (error) {
      logger.warn({ requestId, assistantId, error: error.message }, '[openai-storage] verifyAssistantReady - Failed');
      return { ready: false, error: error.message };
    }
  }

  /**
   * Fallback: Chat Completions without file_search when Responses path fails.
   * Uses standing instructions only (no Assistants API).
   */
  async sendMessageWithChatCompletions(threadId, assistantId, message) {
    try {


      // Get assistant info to get instructions and file content
      const assistant = await this.getAssistant(assistantId);
      if (!assistant) {
        throw new Error(`Assistant ${assistantId} not found`);
      }

      // Get the file content from vector store (if available)
      let contextContent = '';
      if (assistant.tool_resources?.file_search?.vector_store_ids?.length > 0) {
        try {
          const vectorStoreId = assistant.tool_resources.file_search.vector_store_ids[0];
          const vectorStore = await this.getVectorStore(vectorStoreId);
          if (vectorStore.file_counts?.total > 0) {
            // Get file content (simplified - in real implementation you'd need to download and parse)
            contextContent = 'Note: Using file context from assistant vector store for enhanced responses.';
          }
        } catch (fileError) {

        }
      }

      // Build system prompt from assistant instructions
      const systemPrompt = `${assistant.instructions || 'You are a helpful assistant.'}

${contextContent}

IMPORTANT: Answer based on the context and knowledge you have about this specific application specification.`;

      // Use Chat Completions API
      const chatResponse = await this._fetch(`${this.baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: resolveChatModel(assistant.model),
          messages: [
            {
              role: 'system',
              content: systemPrompt
            },
            {
              role: 'user',
              content: message
            }
          ],
          temperature: typeof assistant.temperature === 'number' ? assistant.temperature : 1.0,
          max_tokens: 2048
        })
      });

      if (!chatResponse.ok) {
        const errorText = await chatResponse.text();

        throw new Error(`Chat Completions API failed: ${errorText}`);
      }

      const chatData = await chatResponse.json();
      if (chatData.choices && chatData.choices.length > 0 && chatData.choices[0].message) {

        return chatData.choices[0].message.content;
      }

      throw new Error('No response from Chat Completions API');

    } catch (error) {

      throw error;
    }
  }

  /**
   * Stateless Responses API call with structured JSON output (no conversation / file_search).
   * Used by Living AI refinement (impact-preview, refine-section).
   * @param {{ instructions: string, input: string|Array, schema: object, schemaName: string, model?: string, strict?: boolean }} opts
   * @returns {Promise<object>} Parsed JSON object
   */
  async createJsonResponse(opts = {}) {
    const requestId = `json-response-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const startTime = Date.now();
    const model = resolveChatModel(opts.model);
    const schemaName = opts.schemaName || 'structured_output';
    const input =
      typeof opts.input === 'string'
        ? [{ role: 'user', content: opts.input }]
        : Array.isArray(opts.input)
          ? opts.input
          : [{ role: 'user', content: JSON.stringify(opts.input || {}) }];

    const body = {
      model,
      instructions: opts.instructions || 'Return valid JSON matching the requested schema.',
      input,
      text: {
        format: {
          type: 'json_schema',
          name: schemaName,
          strict: opts.strict === true,
          schema: opts.schema || { type: 'object', additionalProperties: true }
        }
      },
      store: false
    };

    logger.debug({ requestId, model, schemaName }, '[openai-storage] createJsonResponse - Starting');

    const response = await this._fetch(`${this.baseURL}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error(
        { requestId, status: response.status, errorText: errorText.slice(0, 500) },
        '[openai-storage] createJsonResponse - Error'
      );
      throw new Error(`Responses API failed: ${errorText}`);
    }

    const data = await response.json();
    const text = this.extractResponseText(data);
    if (!text) {
      throw new Error('No response text from Responses API');
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start >= 0 && end > start) {
        parsed = JSON.parse(text.slice(start, end + 1));
      } else {
        throw new Error('Failed to parse JSON from Responses API');
      }
    }

    logger.info(
      {
        requestId,
        model,
        schemaName,
        duration: `${Date.now() - startTime}ms`,
        inputTokens: data.usage?.input_tokens,
        outputTokens: data.usage?.output_tokens
      },
      '[openai-storage] createJsonResponse - Success'
    );

    return parsed;
  }
}

module.exports = OpenAIStorageService;


'use strict';

const express = require('express');
const {
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION
} = require('./constants');

function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

function jsonRpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id: id ?? null, error: err };
}

/**
 * Create MCP v2 JSON-RPC 2.0 Streamable HTTP handlers.
 * @param {object} deps
 * @param {ReturnType<import('./mcp-tools').createMcpToolRunner>} deps.tools
 * @param {Function} deps.requireScopedToken - middleware setting req.cpToken
 */
function createMcpV2Router(deps) {
  const router = express.Router();
  const tools = deps.tools;
  const requireScopedToken = deps.requireScopedToken;

  async function handleRpc(req, res) {
    const body = req.body;
    // Notifications may arrive as a single object or batch
    const messages = Array.isArray(body) ? body : [body];

    const responses = [];
    for (const msg of messages) {
      if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
        responses.push(jsonRpcError(null, -32600, 'Invalid Request'));
        continue;
      }

      const { id, method, params } = msg;
      const isNotification = id === undefined;

      try {
        if (method === 'initialize') {
          const result = {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false }
            },
            serverInfo: {
              name: MCP_SERVER_NAME,
              version: MCP_SERVER_VERSION
            }
          };
          if (!isNotification) responses.push(jsonRpcResult(id, result));
          continue;
        }

        if (method === 'notifications/initialized' || method === 'initialized') {
          // Notification — no JSON-RPC response body required
          continue;
        }

        if (method === 'ping') {
          if (!isNotification) responses.push(jsonRpcResult(id, {}));
          continue;
        }

        if (method === 'tools/list') {
          if (!isNotification) {
            responses.push(jsonRpcResult(id, { tools: tools.listTools() }));
          }
          continue;
        }

        if (method === 'tools/call') {
          const name = params?.name;
          const args = params?.arguments || params?.args || {};
          if (!name) {
            if (!isNotification) {
              responses.push(jsonRpcError(id, -32602, 'Missing tool name'));
            }
            continue;
          }
          try {
            const toolResult = await tools.callTool(name, args, {
              userId: req.cpToken.userId,
              scopes: req.cpToken.scopes
            });
            if (!isNotification) responses.push(jsonRpcResult(id, toolResult));
          } catch (toolErr) {
            const status = toolErr.statusCode || 500;
            if (status === 403) {
              if (!isNotification) {
                responses.push(
                  jsonRpcError(id, -32003, toolErr.message || 'Insufficient scopes', {
                    code: toolErr.code || 'INSUFFICIENT_PERMISSIONS'
                  })
                );
              }
            } else if (!isNotification) {
              // MCP tools/call often returns isError content rather than protocol error
              responses.push(
                jsonRpcResult(id, {
                  content: [{ type: 'text', text: toolErr.message || 'Tool error' }],
                  isError: true
                })
              );
            }
          }
          continue;
        }

        if (!isNotification) {
          responses.push(jsonRpcError(id, -32601, `Method not found: ${method}`));
        }
      } catch (err) {
        if (!isNotification) {
          responses.push(jsonRpcError(id, -32603, err.message || 'Internal error'));
        }
      }
    }

    // Pure notification batch → 202 Accepted with empty body
    if (responses.length === 0) {
      return res.status(202).end();
    }

    if (Array.isArray(body)) {
      return res.status(200).json(responses);
    }
    return res.status(200).json(responses[0]);
  }

  /**
   * POST /api/v2/mcp — JSON-RPC 2.0 over Streamable HTTP
   */
  // HTTP layer: valid scoped token only. Per-tool scopes enforced in tools/call.
  router.post('/', requireScopedToken(), async (req, res, next) => {
    try {
      // Disable compression buffering for streaming clients
      res.setHeader('X-Accel-Buffering', 'no');
      await handleRpc(req, res);
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v2/mcp — server capabilities / optional SSE stream
   */
  router.get('/', requireScopedToken(), async (req, res) => {
    const accept = String(req.headers.accept || '');
    const wantsSse = accept.includes('text/event-stream');

    if (wantsSse) {
      // Ensure compression does not buffer SSE
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('x-no-compression', '1');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const hello = {
        jsonrpc: '2.0',
        method: 'notifications/message',
        params: {
          level: 'info',
          data: {
            serverInfo: { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } }
          }
        }
      };
      res.write(`event: message\ndata: ${JSON.stringify(hello)}\n\n`);
      if (typeof res.flush === 'function') res.flush();

      const keepAlive = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
          if (typeof res.flush === 'function') res.flush();
        } catch {
          clearInterval(keepAlive);
        }
      }, 15000);

      req.on('close', () => {
        clearInterval(keepAlive);
      });
      return;
    }

    res.status(200).json({
      ok: true,
      protocolVersion: MCP_PROTOCOL_VERSION,
      serverInfo: { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
      capabilities: { tools: { listChanged: false } },
      transport: 'streamable-http',
      endpoints: { rpc: 'POST /api/v2/mcp', sse: 'GET /api/v2/mcp (Accept: text/event-stream)' }
    });
  });

  return router;
}

module.exports = {
  createMcpV2Router,
  jsonRpcResult,
  jsonRpcError
};

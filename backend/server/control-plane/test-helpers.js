'use strict';

/**
 * In-memory Firestore + Express harness for control-plane tests.
 * Mirrors patterns in share-routes.test.js / living-ai-routes.test.js.
 */

const express = require('express');
const http = require('http');
const { createError, ERROR_CODES } = require('../error-handler');

function deepMerge(target, source) {
  const out = { ...(target || {}) };
  for (const [k, v] of Object.entries(source || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * @param {Record<string, object>} [seed] path → data, e.g. 'specs/spec-1'
 */
function createMemoryDb(seed = {}) {
  const store = new Map();
  for (const [path, value] of Object.entries(seed)) {
    store.set(path, structuredClone(value));
  }

  function makeDoc(path, id) {
    return {
      id,
      async get() {
        if (!store.has(path)) {
          return { exists: false, id, data: () => undefined };
        }
        return {
          exists: true,
          id,
          data: () => structuredClone(store.get(path))
        };
      },
      async set(data, opts = {}) {
        const prev = store.has(path) ? store.get(path) : {};
        const next = opts.merge ? deepMerge(prev, data) : structuredClone(data);
        store.set(path, next);
      },
      async update(data) {
        if (!store.has(path)) {
          const err = new Error('NOT_FOUND');
          err.code = 5;
          throw err;
        }
        store.set(path, deepMerge(store.get(path), data));
      },
      collection(subName) {
        return makeCollection(`${path}/${subName}`);
      }
    };
  }

  function makeCollection(collectionPath) {
    return {
      doc(id) {
        const docId = id || `auto_${Math.random().toString(36).slice(2, 10)}`;
        return makeDoc(`${collectionPath}/${docId}`, docId);
      },
      async add(data) {
        const id = `auto_${Math.random().toString(36).slice(2, 10)}`;
        const path = `${collectionPath}/${id}`;
        store.set(path, structuredClone(data));
        return { id };
      },
      where(field, op, value) {
        return {
          async get() {
            const prefix = `${collectionPath}/`;
            const docs = [];
            for (const [path, data] of store.entries()) {
              if (!path.startsWith(prefix)) continue;
              const rest = path.slice(prefix.length);
              if (rest.includes('/')) continue; // only direct children
              let match = false;
              if (op === '==') match = data[field] === value;
              if (match) {
                const id = rest;
                docs.push({
                  id,
                  data: () => structuredClone(data),
                  exists: true
                });
              }
            }
            return { empty: docs.length === 0, docs, size: docs.length };
          },
          limit() {
            return this;
          },
          orderBy() {
            return this;
          }
        };
      },
      async get() {
        const prefix = `${collectionPath}/`;
        const docs = [];
        for (const [path, data] of store.entries()) {
          if (!path.startsWith(prefix)) continue;
          const rest = path.slice(prefix.length);
          if (rest.includes('/')) continue;
          docs.push({
            id: rest,
            data: () => structuredClone(data),
            exists: true
          });
        }
        return { empty: docs.length === 0, docs, size: docs.length };
      }
    };
  }

  return {
    _store: store,
    collection(name) {
      return makeCollection(name);
    }
  };
}

function authAs(uid) {
  return (req, _res, next) => {
    if (!req.headers.authorization) {
      return next(createError('No valid authorization header', ERROR_CODES.UNAUTHORIZED, 401));
    }
    if (req.headers.authorization === 'Bearer bad') {
      return next(createError('Invalid token', ERROR_CODES.INVALID_TOKEN, 401));
    }
    req.user = uid ? { uid } : null;
    next();
  };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v2', router);
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.status || 500;
    res.status(status).json({
      error: err.message,
      code: err.code || 'ERROR'
    });
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function request(base, method, path, { token, body, headers: extra } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(extra || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json, text };
}

module.exports = {
  createMemoryDb,
  authAs,
  withServer,
  request,
  deepMerge
};

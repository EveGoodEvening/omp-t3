'use strict';

const FRAME_BYTES = 1024 * 1024;

// The proxy already parses each line for Stop correlation. Pass that object
// to the adapters so nested event names and arbitrary spacing are harmless.
function parseFrame(line) {
  try { return JSON.parse(line); } catch { return null; }
}

function stripProviderPrefix(id, provider) {
  const prefix = `${provider}/`;
  while (id.startsWith(prefix) && id.length > prefix.length) id = id.slice(prefix.length);
  return id;
}

module.exports = { FRAME_BYTES, parseFrame, stripProviderPrefix };

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { stripProviderPrefix } = require('../src/frames.js');

test('stripProviderPrefix removes a doubled prefix and leaves other providers alone', () => {
  assert.equal(stripProviderPrefix('zai/glm-5', 'zai'), 'glm-5');
  assert.equal(stripProviderPrefix('zai/zai/glm-5', 'zai'), 'glm-5', 'repeated prefix collapses');
  assert.equal(stripProviderPrefix('openai/gpt', 'zai'), 'openai/gpt', 'other providers untouched');
  assert.equal(stripProviderPrefix('zai/', 'zai'), 'zai/', 'a bare prefix is a real id; keep it');
});

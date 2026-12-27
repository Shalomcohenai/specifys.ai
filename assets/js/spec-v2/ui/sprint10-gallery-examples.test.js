import test from 'node:test';
import assert from 'node:assert/strict';

import { validateSpecV2Example } from '../telemetry/spec-v2-examples-loader.js';
import {
  SPRINT10_GALLERY_EXAMPLE_IDS,
  getSprint10GalleryExample,
  listSprint10GalleryExamples
} from './sprint10-gallery-examples.js';

test('Sprint 10 gallery exports four canonical ids', () => {
  assert.deepEqual([...SPRINT10_GALLERY_EXAMPLE_IDS], [
    'loyalcart',
    'glowdesk',
    'mathtrack',
    'clientsprint'
  ]);
  assert.equal(listSprint10GalleryExamples().length, 4);
});

for (const id of SPRINT10_GALLERY_EXAMPLE_IDS) {
  test(`gallery example ${id} passes Spec 2.0 validation`, () => {
    const example = getSprint10GalleryExample(id);
    assert.ok(example, `missing example ${id}`);
    const result = validateSpecV2Example(example);
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.equal(example.screens.length, 5);
    assert.equal(example.requirements.length, 6);
    assert.equal(example.tasks.length, 6);
    assert.ok(example.integrations.length >= 3);
    assert.ok(example.goToMarket?.launchChecklist?.length >= 3);
  });
}

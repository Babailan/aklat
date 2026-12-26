import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placeBar } from '../src/ui/placeBar';

const area = { top: 50, bottom: 750 };

test('the bar for selected text sits right above it', () => {
  assert.equal(placeBar({ top: 400, bottom: 425 }, 110, area, true), 280);
});

test('near the top of the screen it goes below the text, clear of the handles', () => {
  assert.equal(placeBar({ top: 100, bottom: 125 }, 110, area, true), 157);
  assert.equal(placeBar({ top: 100, bottom: 125 }, 110, area, false), 135);
});

test('it stays on the screen when the text leaves no room on either side', () => {
  assert.equal(placeBar({ top: 60, bottom: 700 }, 110, area, true), 640);
  assert.equal(placeBar({ top: 140, bottom: 740 }, 110, area, true), 50);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from './AppIcons.js';

test('all shared icons render SVG artwork', () => {
  for (const [name, Icon] of Object.entries(icons)) {
    assert.match(renderToStaticMarkup(createElement(Icon)), /<svg/, name);
  }
});

test('refresh spins once and preserves custom labels and classes', () => {
  const html = renderToStaticMarkup(
    createElement(icons.ReloadOutlined, { spin: true, className: 'refresh', 'aria-label': 'Sync' }),
  );
  assert.equal(html.match(/anticon-spin/g)?.length, 1);
  assert.match(html, /aria-label="Sync"/);
  assert.match(html, /class="[^"]*refresh/);
  assert.match(html, /stroke-width="1.8"/);
});

test('expand arrow supports rotation', () => {
  const html = renderToStaticMarkup(createElement(icons.RightOutlined, { rotate: 90 }));
  assert.match(html, /rotate\(90deg\)/);
});

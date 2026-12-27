import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeBalance } from '../renderer.js';

const widths = { '“': 6, '”': 6, '。': 15, '？': 15, '！': 15, '.': 2, '…': 10, ' ': 4 };
const width = text => Array.from(text).reduce((sum, ch) => sum + (widths[ch] ?? 10), 0);

test('aligns the words in both languages independently of the outer quotation marks', () => {
    assert.equal(edgeBalance('“等等。”', width), -15);
    assert.equal(edgeBalance('等等。', width), -15);
    assert.equal(edgeBalance('Wait.', width), -2);
    assert.equal(edgeBalance('“等等。”', width) - edgeBalance('Wait.', width), -13);
    assert.equal(edgeBalance('“Wait.”', width) - edgeBalance('等等。', width), 13);
});

test('balances leading pauses and multiple trailing marks without stripping internal punctuation', () => {
    assert.equal(edgeBalance('……回来', width), 20);
    assert.equal(edgeBalance('“……回来？！”', width), -10);
    assert.equal(edgeBalance('… 回来。', width), -1);
    assert.equal(edgeBalance("Don't stop at 3.5", width), 0);
    assert.equal(edgeBalance('你，好', width), 0);
    assert.equal(edgeBalance('“🌙。”', width), -15);
});

test('empty and punctuation-only lines keep native centering', () => {
    for (const value of ['', '？！', '……', '“...”']) assert.equal(edgeBalance(value, width), 0);
});

test('measures an opening quote together with the adjacent glyph to include kerning', () => {
    const kerned = value => width(value) - (value.startsWith('“A') ? 1.5 : 0);
    assert.equal(edgeBalance('“Are you here.”', kerned), -3.5);
});

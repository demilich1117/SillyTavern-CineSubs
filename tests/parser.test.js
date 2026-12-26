import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDialogue, parseTemplates } from '../parser.js';

const pairs = (text, options) => parseDialogue(text, options).map(p => [p.source, p.translation]);
for (const [text, source, translation] of [
    ['“Good night.”（晚安。）', 'Good night.', '晚安。'],
    ['“Good night.” (中文翻译：“晚安。”)', 'Good night.', '晚安。'],
    ['"Wait!" [等等！]', 'Wait!', '等等！'],
    ['「お帰り」【欢迎回来】', 'お帰り', '欢迎回来'],
    ['『猫だ』「是猫」', '猫だ', '是猫'],
    ['«Salut»\n  （你好）', 'Salut', '你好'],
    ['“走吧。”(Let’s go.)', 'Let’s go.', '走吧。'],
    ['"Go" — “出发”', 'Go', '出发'],
    ["'Don't go.'（别走。）", "Don't go.", '别走。'],
    ['안녕（你好）', '안녕', '你好'],
    ['“I promise.（我保证。）”', 'I promise.', '我保证。'],
    ['See you.\n【再见。】', 'See you.', '再见。'],
    ['Привет ｜ 你好', 'Привет', '你好'],
    ['Guten Abend / 晚上好', 'Guten Abend', '晚上好'],
    ['“Hello.”（你好（小声）！）', 'Hello.', '你好（小声）！'],
    ['原文：またね\n译文：回见', 'またね', '回见'],
    ['EN: Good night. CN: 晚安。', 'Good night.', '晚安。'],
    ['“またね”\r\n“下次见”', 'またね', '下次见'],
]) test(text, () => assert.deepEqual(pairs(text), [[source, translation]]));

test('UTF-16 offsets leave the narrator and speaker intact', () => {
    const raw = '🚉 她说：“Wait!”（等等！） 他点点头。「はい」(好的) 然后跑了。';
    const found = parseDialogue(raw);
    assert.deepEqual(found.map(p => raw.slice(p.start, p.end)), ['“Wait!”（等等！）', '「はい」(好的)']);
});
test('prefer explicit glosses, including turns either side of an action', () => {
    const sample = '“Wait.”（等等。）她拉住他的袖口。“Stay.”（留下来。）';
    const [a, b] = parseDialogue(sample);
    assert.equal(sample.slice(a.end, b.start), '她拉住他的袖口。');
    assert.deepEqual(pairs('“别说了。” “Wait!”（等等！）'), [['Wait!', '等等！']]);
});
test('partial, unmarked, same-language and empty pairs stay put', () => {
    for (const text of ['“晚安”（轻声）', '“Hello” (whispering)', '“Hi”（你好', '“” (你好)', '“Yes”', 'OK\n他低下头。', '“你好” “你好”', '（看看）']) {
        assert.deepEqual(pairs(text), [], text);
    }
});
test('language filter, switches and two-line opt-in', () => {
    assert.deepEqual(pairs('“Hi” (Hola)', { chinese: false }), [['Hi', 'Hola']]);
    assert.deepEqual(pairs('“你好” (Hi)', { chinese: false }), [['你好', 'Hi']]);
    assert.deepEqual(pairs('Go!\n走吧！\n别回头。', { lines: true }), [['Go!', '走吧！']]);
    assert.deepEqual(pairs('“Hi”（你好）', { quoted: false }), []);
    assert.deepEqual(pairs('Hello | 你好', { separated: false }), []);
});
test('templates are literal, may reverse the pair, support newlines and report mistakes', () => {
    const templates = String.raw`原={原文}.*中={译文}
【{译文}】\n-{原文}-
{原文}{译文}
{原文} >> {原文}
x`;
    assert.deepEqual(parseTemplates(templates).invalid, [3, 4, 5]);
    assert.deepEqual(pairs('原=Hi.*中=Hola\n【先走】\n-Go first-', { templates }), [['Hi', 'Hola'], ['Go first', '先走']]);
    assert.deepEqual(pairs('原=Hi...中=Hola', { templates }), []);
});
test('long malformed input has no result', () => {
    assert.deepEqual(pairs('“'.repeat(5000) + 'error（'), []);
});

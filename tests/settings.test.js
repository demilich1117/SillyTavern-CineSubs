import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultReading, loadSettings, storeSettings, presets, readingPresets, styleVariables, normalizeStyle } from '../settings.js';

test('every built-in is normalized, distinct and independent', () => {
    const outputs = presets.map(p => JSON.stringify(styleVariables(p.style)));
    assert.equal(new Set(outputs).size, presets.length);
    for (const { style } of presets) assert.deepEqual(normalizeStyle(style), style);
    const s = loadSettings();
    s.rules.lines = true;
    s.style.srcSize = 35;
    assert.equal(loadSettings().rules.lines, false);
    assert.notEqual(presets[0].style.srcSize, s.style.srcSize);
});
test('malformed values never introduce CSS or invalid controls', () => {
    const s = loadSettings({
        style: { srcColor: 'url(file)', srcLocal: 'Arial";url(abc)', srcFont: '#ff00ff', srcSize: 83, trWeight: 71, opacity: NaN, order: 'hidden' },
        rules: { quoted: 'false', templates: 10 }, enabled: 'false', saved: [null, 42, { name: 'x', style: {} }],
    });
    assert.equal(s.saved.length, 1);
    assert.equal(s.style.srcSize, 40);
    assert.equal(s.rules.quoted, true);
    assert.equal(s.rules.templates, '');
    assert.equal(s.enabled, true);
    assert.doesNotMatch(JSON.stringify(styleVariables(s.style)), /[();]|NaN/);
    assert.equal(s.style.order, presets[0].style.order);
});
test('settings roundtrip retains unrelated keys and copies saved styles', () => {
    const previous = { future: 1, rules: { more: 'yes' }, style: { unknown: 7 } };
    const s = loadSettings(previous);
    s.saved.push({ name: '123', style: { ...presets[1].style } });
    const stored = storeSettings(previous, s);
    assert.deepEqual(loadSettings(stored), s);
    s.saved[0].style.trColor = '#ffffff';
    assert.equal(stored.future, 1);
    assert.equal(stored.style.unknown, 7);
    assert.equal(stored.rules.more, 'yes');
    assert.notEqual(stored.saved, s.saved);
});
test('every style value affects CSS (ordering both lines also changes DOM order)', () => {
    for (const [key, value] of Object.entries(presets[0].style)) {
        const initial = { ...presets[0].style };
        if (key.endsWith('Size')) initial.sizing = 'fixed';
        const example = ({ order: 'onlySource', sizing: 'fixed' })[key] ?? presets.find(p => p.style[key] !== value)?.style[key];
        const change = example ?? (typeof value === 'number' ? value + 1 : typeof value === 'boolean' ? !value : 'Arial');
        assert.notDeepEqual(styleVariables({ ...initial, [key]: change }), styleVariables(initial), key);
    }
});
test('all initial themes scale with the message and both sizes can be fixed independently', () => {
    for (const p of presets) assert.equal(styleVariables(p.style)['tr-size'], '100%');
    const { style } = loadSettings();
    assert.equal(styleVariables(style)['src-size'], '88%');
    Object.assign(style, { sizing: 'fixed', srcSize: 15, trSize: 19 });
    assert.equal(styleVariables(style)['src-size'], '15px');
    assert.equal(styleVariables(style)['tr-size'], '19px');
});
test('inline ruby is the default, with independent settings and safe fallback for obsolete modes', () => {
    const s = loadSettings();
    assert.equal(s.flow, 'ruby');
    assert.equal(s.reading.primary, 'translation');
    assert.equal(styleVariables(s.style, s.reading)['note-size'], '65%');
    s.reading.noteSize = 74;
    s.style = { ...presets[2].style };
    s.flow = 'block';
    assert.deepEqual(loadSettings(storeSettings({}, s)), s);
    assert.equal(loadSettings({ flow: 'stack' }).flow, 'ruby');
    assert.equal(loadSettings({ flow: 'inline' }).flow, 'ruby');
    assert.equal(loadSettings({ reading: { noteSize: 150 } }).reading.noteSize, 90);
    assert.equal(styleVariables({ ...s.style, order: 'onlyTranslation' })['src-show'], 'none');
});
test('ruby editions of the six styles retain their palettes without altering the main font size', () => {
    const outputs = new Set();
    for (const [i, item] of readingPresets.entries()) {
        const vars = styleVariables(presets[0].style, item.style);
        assert.equal(vars['main-color'], presets[i].style.trColor);
        assert.equal(vars['note-color'], presets[i].style.srcColor);
        assert.equal(vars['note-size'], '65%');
        assert.ok(!('main-size' in vars));
        assert.deepEqual(normalizeStyle(item.style, defaultReading), item.style);
        outputs.add(JSON.stringify(vars));
    }
    assert.equal(outputs.size, 6);
});
test('the two libraries can save different styles under the same name', () => {
    const s = loadSettings();
    s.savedReadings.push({ name: '海边', style: { ...readingPresets[2].style, noteSize: 73 } });
    s.saved.push({ name: '海边', style: { ...presets[5].style } });
    const copy = loadSettings(storeSettings(null, s));
    assert.deepEqual(copy, s);
    s.savedReadings[0].style.noteSize = 82;
    assert.equal(copy.savedReadings[0].style.noteSize, 73);
});
test('existing settings and saved ruby styles stay above by default', () => {
    const old = loadSettings({
        reading: { primary: 'source', noteSize: 71 },
        savedReadings: [{ name: '旧样式', style: { marks: false } }],
    });
    assert.equal(old.reading.notePosition, 'over');
    assert.equal(old.reading.noteSize, 71);
    assert.equal(old.savedReadings[0].style.notePosition, 'over');
    assert.equal(old.savedReadings[0].style.marks, false);
    assert.equal(loadSettings({ reading: { notePosition: 'invalid' } }).reading.notePosition, 'over');
});
test('below-line annotations survive saving and move independently of the main language', () => {
    for (const primary of ['source', 'translation']) {
        const s = loadSettings({ reading: { primary, notePosition: 'under' } });
        s.savedReadings.push({ name: '下方', style: { ...s.reading } });
        const restored = loadSettings(storeSettings({}, s));
        assert.equal(restored.reading.primary, primary);
        assert.equal(styleVariables(restored.style, restored.reading)['note-position'], 'under');
        assert.equal(restored.savedReadings[0].style.notePosition, 'under');
        assert.equal(loadSettings().reading.notePosition, 'over');
    }
});

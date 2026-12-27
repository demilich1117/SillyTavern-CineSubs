import { defaultRules } from './parser.js';

export const fonts = {
    sans: ['黑体', '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'],
    serif: ['宋体', 'Georgia, "Songti SC", "Noto Serif CJK SC", SimSun, serif'],
    kai: ['楷体', '"Kaiti SC", KaiTi, STKaiti, cursive'],
    mono: ['等宽', 'Consolas, "SFMono-Regular", "Microsoft YaHei", monospace'],
    host: ['跟随正文', 'inherit'],
};

export const defaultReading = Object.freeze({
    primary: 'translation', notePosition: 'over', noteSize: 65, noteOpacity: 85, marks: true,
    noteFont: 'host', noteWeight: 400, noteTint: false, noteColor: '#ffda88', noteSpacing: 0, noteItalic: false,
    mainFont: 'host', mainWeight: 0, mainTint: false, mainColor: '#ffda70', mainSpacing: 0, mainItalic: false,
    stroke: 0, strokeColor: '#121316', shadow: 0, shadowColor: '#040609',
    fill: '#12151b', opacity: 0, radius: 0,
});

const base = {
    order: 'translation', align: 'center', width: 96, gap: 1, margin: 6, height: 132,
    sizing: 'relative', srcScale: 88, trScale: 100,
    srcColor: '#f4f2ec', srcSize: 14, srcWeight: 400, srcFont: 'sans', srcLocal: '', srcSpacing: 0.1, srcItalic: false,
    trColor: '#ffda70', trSize: 16, trWeight: 600, trFont: 'sans', trLocal: '', trSpacing: 0.2, trItalic: false,
    stroke: 0.75, strokeColor: '#121316', shadow: 2, shadowColor: '#040609',
    fill: '#12151b', opacity: 0, padding: 1, radius: 0, edge: 'none', edgeColor: '#f5ce74', full: false,
};
export const presets = [
    ['院线金', {}],
    ['银幕白', {
        trColor: '#ffffff', srcColor: '#d6dce6', trWeight: 600, srcWeight: 400,
        stroke: 0, shadow: 1, fill: '#07090e', opacity: 80, padding: 7, radius: 5,
    }],
    ['旧胶片', {
        trColor: '#fff1ce', srcColor: '#eadbc4', srcFont: 'serif', trFont: 'serif', srcItalic: true, srcSize: 16, srcScale: 94,
        srcWeight: 400, trWeight: 600, trSpacing: 1.6, gap: 4, stroke: 0.5, shadow: 5, shadowColor: '#2a160d',
    }],
    ['深海蓝', {
        trColor: '#edfaff', srcColor: '#8eddeb', srcSpacing: 0.9, trWeight: 600,
        stroke: 0, shadow: 2, fill: '#061d2c', opacity: 80, padding: 8,
        edge: 'bottom', edgeColor: '#65bdcf', full: true,
    }],
    ['对白本', {
        order: 'source', align: 'left', srcFont: 'mono', srcSize: 16, trSize: 16, trWeight: 500, srcScale: 96,
        trColor: '#eee8da', srcColor: '#f7d49b', stroke: 0, shadow: 1, fill: '#151515', opacity: 70,
        padding: 8, edge: 'left', edgeColor: '#e6ba75', full: true, margin: 6,
    }],
    ['樱花笺', {
        trColor: '#502b37', srcColor: '#774255', trFont: 'kai', trSize: 17, trWeight: 600,
        srcFont: 'serif', srcItalic: true, srcSize: 15, srcScale: 94, srcSpacing: 0.5, stroke: 0, shadow: 0,
        fill: '#fff2f0', opacity: 94, padding: 9, radius: 12,
    }],
].map(([name, overrides]) => ({ name, style: { ...base, ...overrides } }));

// Translate the palette and typography into ruby styling. Keep the base text
// at one em and omit block-only alignment, padding, and decorative rules.
export const readingPresets = presets.map(({ name, style: s }) => ({
    name,
    style: {
        ...defaultReading,
        mainTint: true, mainColor: s.trColor, mainFont: s.trFont, mainWeight: s.trWeight,
        mainSpacing: s.trSpacing / 2, mainItalic: s.trItalic,
        noteTint: true, noteColor: s.srcColor, noteFont: s.srcFont, noteWeight: s.srcWeight,
        noteItalic: s.srcItalic, noteSpacing: Math.min(0.5, s.srcSpacing), noteOpacity: 100,
        stroke: Math.min(s.stroke, 0.5), strokeColor: s.strokeColor,
        shadow: Math.min(3, s.shadow), shadowColor: s.shadowColor,
        fill: s.fill, opacity: s.opacity, radius: Math.min(s.radius, 4),
    },
}));

export const ranges = {
    noteSize: [45, 90, 1, '%'], noteOpacity: [35, 100, 1, '%'],
    noteSpacing: [-0.5, 3, 0.1], mainSpacing: [-0.5, 5, 0.1],
    width: [45, 100, 1, '%'], margin: [0, 36], gap: [0, 20], height: [105, 200, 1, '%'],
    srcSize: [10, 40], trSize: [10, 40], srcSpacing: [-0.5, 5, 0.1], trSpacing: [-0.5, 5, 0.1],
    srcScale: [65, 165, 1, '%'], trScale: [65, 165, 1, '%'],
    stroke: [0, 3, 0.25], shadow: [0, 14], opacity: [0, 100, 1, '%'], padding: [0, 24], radius: [0, 30],
};
const choices = {
    primary: ['translation', 'source'],
    notePosition: ['over', 'under'],
    noteFont: Object.keys(fonts), mainFont: Object.keys(fonts),
    noteWeight: [300, 400, 500, 600, 700, 800, 900], mainWeight: [0, 300, 400, 500, 600, 700, 800, 900],
    sizing: ['relative', 'fixed'],
    order: ['translation', 'source', 'onlySource', 'onlyTranslation'],
    align: ['left', 'center', 'right'], edge: ['none', 'left', 'bottom', 'frame'],
    srcWeight: [300, 400, 500, 600, 700, 800, 900], trWeight: [300, 400, 500, 600, 700, 800, 900],
    srcFont: Object.keys(fonts), trFont: Object.keys(fonts),
};

const isRecord = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
const localFont = value => value.replace(/[^\p{L}\p{N} ._\-]/gu, '').slice(0, 56);

export function normalizeStyle(style, defaults = base) {
    const clean = { ...defaults };
    if (!isRecord(style)) return clean;
    for (const key of Object.keys(defaults)) {
        const value = style[key];
        if (typeof value !== typeof defaults[key]) continue;
        if (ranges[key] && Number.isFinite(value)) {
            const [min, max] = ranges[key];
            clean[key] = Math.min(max, Math.max(min, value));
        } else if (choices[key]?.includes(value) || typeof value === 'boolean') {
            clean[key] = value;
        } else if (key.endsWith('Local')) {
            clean[key] = localFont(value);
        } else if ((key === 'fill' || key.endsWith('Color')) && /^#[0-9a-f]{6}$/i.test(value)) {
            clean[key] = value.toLowerCase();
        }
    }
    return clean;
}

function loadLibrary(items, defaults) {
    if (!Array.isArray(items)) return [];
    return items.filter(item => typeof item?.name === 'string' && item.name.trim() && isRecord(item.style))
        .slice(0, 20).map(item => ({
            name: item.name.trim().slice(0, 24), style: normalizeStyle(item.style, defaults),
        }));
}

export function loadSettings(raw) {
    const data = isRecord(raw) ? raw : {};
    const rules = { ...defaultRules };
    for (const [key, value] of Object.entries(rules)) {
        if (typeof data.rules?.[key] === typeof value) rules[key] = data.rules[key];
    }
    rules.templates = rules.templates.slice(0, 1500);
    return {
        enabled: data.enabled !== false, includeUser: data.includeUser === true,
        flow: data.flow === 'block' ? 'block' : 'ruby', rules,
        reading: normalizeStyle(data.reading, defaultReading), style: normalizeStyle(data.style),
        saved: loadLibrary(data.saved, base), savedReadings: loadLibrary(data.savedReadings, defaultReading),
    };
}

export function storeSettings(previous, settings) {
    return {
        ...previous, ...settings,
        rules: { ...previous?.rules, ...settings.rules },
        reading: { ...previous?.reading, ...settings.reading },
        style: { ...previous?.style, ...settings.style },
        saved: structuredClone(settings.saved),
        savedReadings: structuredClone(settings.savedReadings),
    };
}

function effects(s, prefix) {
    return {
        [prefix + 'radius']: s.radius + 'px',
        [prefix + 'bg']: s.fill + Math.round(s.opacity * 255 / 100).toString(16).padStart(2, '0'),
        [prefix + 'stroke']: (s.stroke * 2) + 'px ' + s.strokeColor,
        [prefix + 'shadow']: s.shadow ? '0 1px ' + s.shadow + 'px ' + s.shadowColor + ', 0 1px 2px ' + s.shadowColor : 'none',
    };
}

export function styleVariables(style, reading = defaultReading) {
    const s = style;
    const vars = {
        'note-position': reading.notePosition, 'note-size': reading.noteSize + '%', 'note-opacity': reading.noteOpacity / 100,
        ...effects(reading, 'ruby-'), ...effects(s, ''),
        align: s.align, width: s.width + '%', gap: s.gap + 'px', margin: s.margin + 'px',
        height: s.height / 100, padding: s.padding + 'px',
        size: s.full ? '100%' : 'fit-content',
        left: s.align === 'left' ? '0' : 'auto', right: s.align === 'right' ? '0' : 'auto',
        border: ({ none: '0', left: '0 0 0 3px', bottom: '0 0 1px', frame: '1px' })[s.edge],
        edge: s.edgeColor,
        'src-show': s.order === 'onlyTranslation' ? 'none' : 'block',
        'tr-show': s.order === 'onlySource' ? 'none' : 'block',
    };
    for (const p of ['note', 'main']) {
        vars[p + '-font'] = fonts[reading[p + 'Font']][1];
        vars[p + '-weight'] = reading[p + 'Weight'] || 'inherit';
        vars[p + '-color'] = reading[p + 'Tint'] ? reading[p + 'Color'] : 'currentColor';
        vars[p + '-spacing'] = reading[p + 'Spacing'] + 'px';
        vars[p + '-style'] = reading[p + 'Italic'] ? 'italic' : 'normal';
    }
    for (const p of ['src', 'tr']) {
        const local = s[p + 'Local'].trim();
        const fallback = fonts[s[p + 'Font']][1];
        vars[p + '-font'] = local ? '"' + local + '", ' + (fallback === 'inherit' ? 'sans-serif' : fallback) : fallback;
        vars[p + '-color'] = s[p + 'Color'];
        vars[p + '-weight'] = s[p + 'Weight'];
        vars[p + '-size'] = s.sizing === 'relative' ? s[p + 'Scale'] + '%' : s[p + 'Size'] + 'px';
        vars[p + '-spacing'] = s[p + 'Spacing'] + 'px';
        vars[p + '-style'] = s[p + 'Italic'] ? 'italic' : 'normal';
    }
    return vars;
}

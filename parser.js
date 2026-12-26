// All offsets use UTF-16, matching DOM Text.splitText. Never interpret user input as a regexp.
const quotes = new Map(Object.entries({
    '“': '”', '"': '"', '「': '」', '『': '』', '«': '»', '＂': '＂', '‘': '’', "'": "'", '《': '》', '„': '“',
}));
const brackets = new Map(Object.entries({
    '（': '）', '(': ')', '[': ']', '【': '】', '［': '］', '〔': '〕', '〈': '〉', '{': '}',
}));
const wrappers = new Map([...quotes, ...brackets]);
const sourceLabel = /^(?:原文|原句|原台词|外语|英语|英文|日语|日文|韩语|韩文|en|jp|ja|ko|eng|original|source|english|japanese)\s*[:：]\s*/i;
const targetLabel = /^(?:中译|翻译|译文|译|中文翻译|中文|汉译|中字|zh(?:-cn)?|cn|chinese|translation)\s*[:：]\s*/i;
const separator = /(?:\s+(?:—{1,2}|–|\/|－|-)\s+|[｜|]{1,2}|→|=>|(?<!:)\/\/|::|／)/u;
const joiner = /^[^\S\n]*(?:[|｜]{1,2}|→|=>|—{1,2}|\/{1,2}|／|[-:：])?[^\S\n]*(?:\n[^\S\n]*)?/u;
const maxSide = 1800;

function readWrapped(text, start, pairs) {
    const open = text[start];
    const close = pairs.get(open);
    if (!close || (open === "'" && /[\p{L}\d]/u.test(text[start - 1] ?? ''))) return;
    let depth = 1;
    for (let i = start + 1; i < text.length && i <= start + maxSide; i++) {
        if (text[i] === '\n') break;
        if (text[i] === close) {
            if (close === "'" && /\p{L}/u.test(text[i + 1] ?? '')) continue;
            if (--depth === 0) return { value: text.slice(start + 1, i), end: i + 1 };
        } else if (text[i] === open && open !== close) {
            depth++;
        }
    }
}

function unwrap(value) {
    value = value.trim();
    const wrapped = readWrapped(value, 0, wrappers);
    return wrapped?.end === value.length ? wrapped.value.trim() : value;
}

function trailingPair(line) {
    if (line.length > 2 * maxSide + 2) return;
    for (let j = 1; j < line.length; j++) {
        if (!brackets.has(line[j])) continue;
        const b = readWrapped(line, j, brackets);
        if (b?.end === line.length) return [line.slice(0, j), b.value.trim()];
    }
}

function language(value) {
    if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(value)) return 'other';
    const han = value.match(/\p{Script=Han}/gu)?.length ?? 0;
    const letters = value.match(/\p{L}/gu)?.length ?? 0;
    if (han && (han >= 2 || han * 3 >= letters)) return 'zh';
    return letters ? 'other' : 'unknown';
}

// A literal template covers a whole line (or two adjacent lines). Explicit tags
// also work for pairs where both languages use the same script.
export function parseTemplates(raw = '') {
    const valid = [];
    const invalid = [];
    for (const [i, item] of raw.split(/\r?\n/).entries()) {
        const line = item.trim().replaceAll('\\n', '\n');
        if (!line) continue;
        const parts = line.split(/(\{原文\}|\{译文\})/u);
        if (parts.length !== 5 || parts[1] === parts[3] || !parts[2] ||
            line.length > 180 || line.split('\n').length > 2 || /[\n]/.test(parts[0] + parts[4])) {
            invalid.push(i + 1);
            continue;
        }
        valid.push({ prefix: parts[0], middle: parts[2], suffix: parts[4], reverse: parts[1] === '{译文}' });
    }
    return { valid, invalid };
}

function matchTemplate(line, rule) {
    const { prefix, middle, suffix, reverse } = rule;
    if (!line.startsWith(prefix) || !line.endsWith(suffix)) return;
    const pivot = line.indexOf(middle, prefix.length);
    if (pivot < 0) return;
    const left = line.slice(prefix.length, pivot);
    const right = line.slice(pivot + middle.length, line.length - suffix.length);
    if (left.includes('\n') || right.includes('\n')) return;
    return reverse ? [right, left] : [left, right];
}

export const defaultRules = {
    quoted: true, brackets: true, separated: true, labels: true, lines: false,
    chinese: true, templates: '',
};

export function parseDialogue(text, options = {}) {
    const rules = { ...defaultRules, ...options };
    const templates = parseTemplates(rules.templates).valid;
    const matches = [];
    let occupied = 0;

    function add(start, end, first, second, format, explicit = false) {
        if (start < occupied) return false;
        let source = unwrap(first.replace(sourceLabel, ''));
        let translation = unwrap(second.replace(targetLabel, ''));
        if (!source || !translation || source === translation ||
            source.length > maxSide || translation.length > maxSide) return false;
        if (!explicit && rules.chinese) {
            const a = language(source);
            const b = language(translation);
            if (a === 'zh' && b === 'other') [source, translation] = [translation, source];
            else if (a !== 'other' || b !== 'zh') return false;
        }
        matches.push({ start, end, source, translation, format });
        occupied = end;
        return true;
    }

    const lines = [];
    let offset = 0;
    for (const raw of text.split('\n')) {
        const line = raw.trim();
        const start = offset + raw.length - raw.trimStart().length;
        lines.push({ start, end: start + line.length, line });
        offset += raw.length + 1;
    }

    for (let i = 0; i < lines.length; i++) {
        const { start, end, line } = lines[i];
        if (!line || end <= occupied) continue;
        const next = lines[i + 1];
        if (start >= occupied) {
            for (const rule of templates) {
                const two = rule.middle.includes('\n');
                if (two && !next?.line) continue;
                const pair = matchTemplate(two ? line + '\n' + next.line : line, rule);
                if (pair && add(start, two ? next.end : end, ...pair, '自定义', true)) break;
            }
            if (end <= occupied) continue;
            if (rules.labels && sourceLabel.test(line)) {
                if (next?.line && targetLabel.test(next.line) &&
                    add(start, next.end, line, next.line, '语言标签', true)) continue;
                const split = line.search(/\s+(?=(?:中文翻译|翻译|译文|中文|中译|zh|cn|translation)\s*[:：])/i);
                if (split > 0 && add(start, end, line.slice(0, split), line.slice(split).trim(), '语言标签', true)) continue;
            }
        }

        // A quoted phrase can be surrounded by narration, repeated in one line,
        // or followed by a wrapped translation in the next paragraph.
        if (rules.quoted) {
            const lastClose = new Map();
            for (let pos = Math.max(occupied, start); pos < end; pos++) {
                const close = quotes.get(text[pos]);
                if (!close) continue;
                if (!lastClose.has(close)) lastClose.set(close, start + line.lastIndexOf(close));
                if (lastClose.get(close) <= pos) continue;
                const a = readWrapped(text, pos, quotes);
                if (!a) continue;
                const gap = text.slice(a.end, a.end + 100).match(joiner)[0];
                const secondStart = a.end + gap.length;
                const b = readWrapped(text, secondStart, wrappers);
                // In “旁白” “Hi”（你好）the second quote belongs to its own gloss.
                const hasGloss = b && quotes.has(text[secondStart]) &&
                    /^\s*[（(【[［〔〈{]/u.test(text.slice(b.end, b.end + 32));
                if (b && !hasGloss && add(pos, b.end, a.value, b.value.trim(), '引号配对')) {
                    pos = b.end - 1;
                    continue;
                }
                const inside = trailingPair(a.value.trim());
                if (inside && add(pos, a.end, ...inside, '引号内译文')) pos = a.end - 1;
                else if (text[pos] === text[a.end - 1]) pos = a.end - 1;
            }
        }
        if (occupied > start) continue;

        if (rules.brackets && !quotes.has(line[0])) {
            const pair = trailingPair(line);
            if (pair && add(start, end, ...pair, '行尾括号')) continue;
            if (next?.line && brackets.has(next.line[0]) && readWrapped(next.line, 0, brackets)?.end === next.line.length &&
                add(start, next.end, line, next.line, '换行括号')) continue;
        }

        if (rules.separated && line.length <= 2 * maxSide + 100) {
            const sep = separator.exec(line);
            if (sep && add(start, end, line.slice(0, sep.index), line.slice(sep.index + sep[0].length).trim(), '分隔符')) continue;
        }

        if (rules.lines && next?.line && !sourceLabel.test(next.line)) {
            add(start, next.end, line, next.line, '相邻两行');
        }
    }
    return matches;
}

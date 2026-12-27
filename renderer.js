import { parseDialogue } from './parser.js';
import { styleVariables } from './settings.js';

// Only marks at the edges shift the centre. Apostrophes, decimal points and
// pauses inside a line are part of the run that the reader sees.
export function edgeBalance(text, width) {
    const start = text.match(/^[\p{P}\s]+/u)?.[0] ?? '';
    if (start.length === text.length) return 0;
    const end = text.match(/[\p{P}\s]+$/u)?.[0] ?? '';
    // A leading quote may kern against the first letter (e.g. “A).
    const first = String.fromCodePoint(text.codePointAt(start.length));
    const leading = start ? width(start + first) - width(first) : 0;
    return leading - (end ? width(end) : 0);
}

let ruler;
function measureLine(element) {
    const css = getComputedStyle(element);
    const text = element.textContent;
    ruler.font = css.font || [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(' ');
    ruler.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
    const width = value => ruler.measureText(value).width;
    return {
        em: parseFloat(css.fontSize),
        width: width(text),
        balance: edgeBalance(text, width) * (css.direction === 'rtl' ? -1 : 1),
    };
}

// Read fonts in one batch after insertion. Padding the annotation lets native
// ruby reserve the right width even when it is wider than the main text.
const unaligned = new Set();
function alignPending() {
    ruler ??= document.createElement('canvas').getContext('2d');
    const changes = [];
    for (const ruby of unaligned) {
        if (!ruler || !ruby.isConnected || !ruby.firstElementChild || ruby.closest('dialog:not([open])')) continue;
        const base = measureLine(ruby.firstElementChild);
        const note = measureLine(ruby.lastElementChild);
        if (!base.em || !note.em) continue;
        const delta = base.balance - note.balance;
        // Keep short replies together at line ends. Let longer cues wrap.
        const compact = Math.max(base.width, note.width + Math.abs(delta)) <= 6 * base.em;
        // Bound the extra space for unusually long runs of punctuation.
        const offset = Math.max(-4 * base.em, Math.min(4 * base.em, delta)) / note.em;
        changes.push({ ruby, compact, offset });
    }
    unaligned.clear();
    for (const { ruby, compact, offset } of changes) {
        ruby.classList.toggle('cs-compact', compact);
        ruby.lastElementChild.style.setProperty('--cs-balance', offset + 'em');
    }
}

function queueReading(ruby) {
    if (!unaligned.size) queueMicrotask(alignPending);
    unaligned.add(ruby);
}

export function alignReadings(root) {
    root.querySelectorAll('ruby.cs-reading').forEach(queueReading);
}

export function applyStyle(element, style, reading) {
    let typographyChanged = false;
    for (const [key, value] of Object.entries(styleVariables(style, reading))) {
        if (element.style.getPropertyValue('--cs-' + key) === String(value)) continue;
        if (/^(main|note)-(font|weight|style|spacing|size)$/.test(key)) typographyChanged = true;
        element.style.setProperty('--cs-' + key, value);
    }
    if (typographyChanged) alignReadings(element);
}

export function makeCue({ source, translation }, order, reading) {
    if (reading) {
        const ruby = document.createElement('ruby');
        ruby.className = 'cs-reading';
        const base = document.createElement('span');
        const note = document.createElement('rt');
        const [main, small] = reading.primary === 'source' ? [source, translation] : [translation, source];
        base.dir = note.dir = 'auto';
        base.textContent = reading.marks ? '“' + main + '”' : main;
        note.textContent = small;
        ruby.append(base, note);
        queueReading(ruby);
        return ruby;
    }
    const cue = document.createElement('span');
    cue.className = 'cs-cue';
    for (const [name, value] of [['src', source], ['tr', translation]]) {
        const line = document.createElement('span');
        line.className = 'cs-' + name;
        line.dir = 'auto';
        line.textContent = value;
        if (name === 'tr' && order === 'translation') cue.prepend(line);
        else cue.append(line);
    }
    return cue;
}

const simpleInline = new Set(['Q', 'EM', 'I', 'STRONG', 'B', 'U', 'S', 'DEL', 'SPAN', 'MARK', 'FONT', 'SMALL', 'BDI']);
const excluded = '.cs-cue, .cs-reading, [hidden], [aria-hidden="true"], [contenteditable], [role="button"], .edit_textarea';

// Map the visible text back to its original nodes. A <q> from ST and a following
// parenthesis in a sibling text node can form one pair. Interactive islands,
// code, details, tables and unknown elements are hard boundaries.
function textRuns(root) {
    const runs = [];
    let text = '';
    let tokens = [];
    function flush() {
        if (tokens.length) runs.push({ text, tokens });
        text = '';
        tokens = [];
    }
    function append(node, value, skip = 0) {
        if (!value) return;
        tokens.push({ node, start: text.length, end: text.length + value.length, skip });
        text += value;
    }
    function visit(parent) {
        for (const node of parent.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) {
                // Showdown may emit both a BR and a literal newline.
                const skip = text.endsWith('\n') && node.data.startsWith('\n') ? 1 : 0;
                append(node, node.data.slice(skip), skip);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.matches(excluded)) {
                    flush();
                } else if (node.tagName === 'BR') {
                    append(node, '\n');
                } else if (simpleInline.has(node.tagName)) {
                    visit(node);
                } else if (node.tagName === 'P') {
                    if (text && !text.endsWith('\n')) text += '\n';
                    visit(node);
                    if (!text.endsWith('\n')) text += '\n';
                } else {
                    flush();
                    if (['DIV', 'BLOCKQUOTE', 'UL', 'OL', 'LI'].includes(node.tagName)) visit(node);
                    flush();
                }
            }
        }
    }
    visit(root);
    flush();
    return runs;
}

// Work backwards so earlier offsets remain valid. Keep the displaced originals
// off the DOM: copying or reading text won't duplicate the hidden dialogue.
const changes = new WeakMap();

export function restore(root) {
    const edits = changes.get(root);
    if (!edits) return;
    const splitParents = new Set();
    for (const { marker, removed, split } of edits) {
        if (!root.contains(marker)) continue; // ST already replaced this content.
        if (split) splitParents.add(marker.parentNode);
        marker.replaceWith(removed);
    }
    for (const parent of splitParents) parent.normalize();
    changes.delete(root);
}

export function decorate(root, { rules, style, flow, reading }) {
    const edits = [];
    for (const { text, tokens } of textRuns(root)) {
        let cursor = tokens.length - 1;
        for (const match of parseDialogue(text, rules).reverse()) {
            while (cursor >= 0 && tokens[cursor].start >= match.end) cursor--;
            for (let i = cursor; i >= 0 && tokens[i].end > match.start; i--) {
                const { node, start, end, skip } = tokens[i];
                const first = start <= match.start;
                let removed = node;
                let split = false;
                if (node.nodeType === Node.TEXT_NODE) {
                    const from = Math.max(0, match.start - start) + skip;
                    const to = Math.min(end, match.end) - start + skip;
                    if (to < node.length) {
                        node.splitText(to);
                        split = true;
                    }
                    if (from > 0) {
                        removed = node.splitText(from);
                        split = true;
                    }
                }
                // Remove a whole ST quote wrapper, where possible, along with its text.
                if (removed.parentNode.tagName === 'Q' && removed.parentNode.childNodes.length === 1) {
                    removed = removed.parentNode;
                }
                const marker = first ? makeCue(match, style.order, flow === 'ruby' ? reading : null) : document.createComment('cs');
                removed.replaceWith(marker);
                edits.push({ marker, removed, split });
            }
        }
    }
    if (edits.length) changes.set(root, edits);
}

const content = '.mes[mesid] > .mes_block > .mes_text';

export function watchChat(chat, settings, getContext) {
    const pending = new Set();
    const structure = () => settings.flow === 'ruby'
        ? 'ruby-' + settings.reading.primary + '-' + settings.reading.marks
        : 'block-' + settings.style.order;
    let current = structure();
    let frame;
    const observer = new MutationObserver(records => {
        for (const record of records) {
            const target = record.target.nodeType === Node.TEXT_NODE ? record.target.parentElement : record.target;
            if (!target || target.closest('.cs-cue, .cs-reading')) continue;
            const root = target.closest(content);
            if (root) pending.add(root);
            else if (record.type === 'attributes') collect(target);
            else for (const node of record.addedNodes) collect(node);
        }
        schedule();
    });
    function collect(node) {
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        if (node.matches(content)) pending.add(node);
        else node.querySelectorAll(content).forEach(root => pending.add(root));
    }
    function schedule() {
        if (pending.size && !frame) frame = requestAnimationFrame(paint);
    }
    function paint() {
        frame = undefined;
        observer.disconnect();
        const locked = chat.scrollHeight - chat.clientHeight - chat.scrollTop < 4;
        const stream = getContext().streamingProcessor;
        try {
            for (const root of pending) {
                if (!chat.contains(root)) continue;
                const mes = root.closest('.mes');
                restore(root);
                if (!settings.enabled || mes.getAttribute('is_system') === 'true' ||
                    (!settings.includeUser && mes.getAttribute('is_user') === 'true') ||
                    root.querySelector('.edit_textarea')) continue;
                // Let SillyTavern own the DOM while it is morphing text segments.
                if (stream && !stream.isFinished && !stream.isStopped &&
                    (root === stream.messageTextDom || Number(mes.getAttribute('mesid')) === stream.messageId)) continue;
                decorate(root, settings);
            }
            if (locked) chat.scrollTop = chat.scrollHeight;
        } finally {
            pending.clear();
            if (settings.enabled) observer.observe(chat, {
                childList: true, characterData: true, attributes: true, subtree: true,
                attributeFilter: ['is_user', 'is_system'],
            });
        }
    }
    function refresh() {
        collect(chat);
        schedule();
    }
    function updateStyle() {
        const locked = chat.scrollHeight - chat.clientHeight - chat.scrollTop < 4;
        applyStyle(chat, settings.style, settings.reading);
        if (current !== structure()) {
            current = structure();
            refresh();
        }
        if (locked) chat.scrollTop = chat.scrollHeight;
    }
    function finish(id) {
        if (!settings.enabled) return;
        if (Number.isInteger(id)) collect(chat.querySelector('.mes[mesid="' + id + '"]') ?? chat);
        else collect(chat.querySelector('.mes.last_mes') ?? chat);
        schedule();
    }
    const { eventSource, eventTypes } = getContext();
    const fontsReady = () => alignReadings(chat);
    document.fonts.addEventListener('loadingdone', fontsReady);
    const onStop = () => finish();
    eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, finish);
    eventSource.on(eventTypes.GENERATION_STOPPED, onStop);
    eventSource.on(eventTypes.GENERATION_ENDED, onStop);
    updateStyle();
    collect(chat);
    paint();
    return {
        updateStyle, refresh,
        destroy() {
            cancelAnimationFrame(frame);
            observer.disconnect();
            document.fonts.removeEventListener('loadingdone', fontsReady);
            eventSource.removeListener(eventTypes.CHARACTER_MESSAGE_RENDERED, finish);
            eventSource.removeListener(eventTypes.GENERATION_STOPPED, onStop);
            eventSource.removeListener(eventTypes.GENERATION_ENDED, onStop);
            chat.querySelectorAll(content).forEach(restore);
            for (const key of Object.keys(styleVariables(settings.style))) chat.style.removeProperty('--cs-' + key);
        },
    };
}

import { parseDialogue, parseTemplates } from './parser.js';
import { defaultReading, fonts, normalizeStyle, presets, ranges, readingPresets } from './settings.js';
import { alignReadings, applyStyle, decorate, makeCue } from './renderer.js';

const sample = flow => flow === 'block' ? '“We still have time.”（我们还有时间。）'
    : '“Wait.”（等等。）她拉住他的袖口。“Stay.”（留下来。）';
const pages = ['reading', 'rubyFont', 'layout', 'font', 'effects', 'rules'];
const mobile = '(max-width: 760px)';

function element(tag, className, content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (content) el.textContent = content;
    return el;
}

function button(text, className = '') {
    const el = element('button', className, text);
    el.type = 'button';
    return el;
}

function optionList(input, options) {
    input.replaceChildren(...Object.entries(options).map(([value, title]) => new Option(title, value)));
}

function buildFields(dialog) {
    const panels = Object.fromEntries(pages.map(name => [name, dialog.querySelector('[data-cs-panel="' + name + '"]')]));
    let group;
    function section(page, title) {
        group = element('div', 'cs-section');
        group.append(element('h3', '', title));
        panels[page].append(group);
    }
    function control(key, name, type, options) {
        const row = element('label', 'cs-field cs-' + type);
        const input = element(type === 'select' || type === 'textarea' ? type : 'input');
        input.setAttribute('aria-label', name);
        if (type === 'select') optionList(input, options);
        else if (type !== 'textarea') input.type = type;
        input.dataset.csKey = key;
        row.append(element('span', '', name), input);
        if (type === 'range') {
            const [min, max, step = 1] = ranges[key];
            Object.assign(input, { min, max, step });
            row.append(element('output'));
        }
        if (type === 'color') row.insertBefore(element('output'), input);
        group.append(row);
        return input;
    }
    const note = text => group.append(element('p', 'cs-note', text));
    const range = (key, title) => control(key, title, 'range');
    const check = (key, title) => control(key, title, 'checkbox');
    const color = (key, title) => control(key, title, 'color');
    const select = (key, title, items) => control(key, title, 'select', items);
    const fontOptions = Object.fromEntries(Object.entries(fonts).map(([k, v]) => [k, v[0]]));
    const weights = { 300: '300 细', 400: '400 常规', 500: '500 中等', 600: '600 半粗', 700: '700 粗', 800: '800 特粗', 900: '900 黑' };

    section('reading', '行内注音');
    select('primary', '正文使用', { translation: '中文译文', source: '外语原文' });
    select('notePosition', '小字位置', { over: '上方', under: '下方' });
    range('noteSize', '小字比例');
    range('noteOpacity', '小字不透明度');
    check('marks', '台词加引号');
    note('小字对准台词文字的中心，首尾标点不参与居中。');
    section('reading', '配色');
    check('mainTint', '单独设置台词颜色');
    color('mainColor', '台词颜色');
    check('noteTint', '单独设置小字颜色');
    color('noteColor', '小字颜色');
    for (const [prefix, title] of [['main', '正文台词'], ['note', '注音小字']]) {
        section('rubyFont', title);
        select(prefix + 'Font', '字体', fontOptions);
        select(prefix + 'Weight', '字重', prefix === 'main' ? { 0: '跟随正文', ...weights } : weights);
        range(prefix + 'Spacing', '字距');
        check(prefix + 'Italic', '斜体');
    }

    section('layout', '独立字幕');
    select('order', '显示方式', {
        translation: '先译文，后原文', source: '先原文，后译文',
        onlyTranslation: '只显示译文', onlySource: '只显示原文',
    });
    select('align', '对齐', { left: '靠左', center: '居中', right: '靠右' });
    note('每组字幕独立成段。切换模式时会保留各自的样式。');
    section('layout', '留白与间距');
    range('width', '最大宽度');
    range('height', '行高');
    range('gap', '双语间距');
    range('margin', '段前段后');

    section('font', '字号');
    select('sizing', '字号模式', { relative: '跟随正文', fixed: '固定像素' });
    for (const [prefix, title] of [['tr', '译文'], ['src', '原文']]) {
        range(prefix + 'Scale', title + '比例');
        range(prefix + 'Size', title + '字号');
    }
    note('跟随正文时，100% 和当前消息字号相同，调整酒馆字体大小后会一起变化。');
    for (const [prefix, title] of [['tr', '译文'], ['src', '原文']]) {
        section('font', title);
        color(prefix + 'Color', '文字颜色');
        select(prefix + 'Font', '字体', fontOptions);
        const local = control(prefix + 'Local', '本地字体', 'text');
        local.placeholder = '可选，填已安装的字体名';
        local.maxLength = 56;
        select(prefix + 'Weight', '字重', weights);
        range(prefix + 'Spacing', '字距');
        check(prefix + 'Italic', '斜体');
    }
    note('本地字体优先。设备上找不到时，使用上面所选的字体。');

    section('effects', '文字光影');
    range('stroke', '描边宽度');
    color('strokeColor', '描边颜色');
    range('shadow', '阴影模糊');
    color('shadowColor', '阴影颜色');
    section('effects', '文字底衬');
    color('fill', '背景颜色');
    range('opacity', '不透明度');
    range('padding', '内边距');
    range('radius', '圆角');
    check('full', '铺满最大宽度');
    select('edge', '装饰线', { none: '无', left: '左侧', bottom: '底边', frame: '边框' });
    color('edgeColor', '线条颜色');

    section('rules', '试一段台词');
    const example = element('textarea');
    example.rows = 3;
    example.maxLength = 5000;
    example.setAttribute('aria-label', '测试台词');
    example.placeholder = sample('block');
    const result = element('p', 'cs-note');
    result.setAttribute('role', 'status');
    group.append(example, result);
    note('使用聊天里看得到的文字。测试内容只留在当前窗口。');
    section('rules', '自动配对');
    check('includeUser', '也处理我发送的消息');
    check('chinese', '检查外语和中文，自动判断顺序');
    note('关闭后也能识别其他语种组合，默认第一句是原文。明确的语言标签和自定义格式独立生效。');
    check('quoted', '引号配对　“Hi”（你好）或「Hi」「你好」');
    check('brackets', '行尾括号　Hi【你好】');
    check('separated', '分隔符　Hi ｜ 你好、Hi / 你好');
    check('labels', '语言标签　原文：Hi　译文：你好');
    check('lines', '相邻两行　无需引号或括号');
    note('相邻两行容易把旁白当作翻译，建议只在输出格式固定时打开。');
    section('rules', '自定义格式');
    const templates = control('templates', '每行一个模板', 'textarea');
    templates.placeholder = '【{原文}】 >> {译文}';
    templates.maxLength = 1500;
    templates.rows = 3;
    const warning = element('p', 'cs-warning');
    warning.setAttribute('role', 'status');
    group.append(warning);
    note('写出整行格式，用 {原文} 和 {译文} 占位，中间要有分隔符。用 \\n 表示换行。模板优先匹配，空格和符号按字面识别。');
    return { example, result, warning };
}

function syncField(input, value) {
    const key = input.dataset.csKey;
    if (input.type === 'checkbox') input.checked = value;
    else if (input.value !== String(value)) input.value = value;
    if (input.type === 'range') {
        const unit = ranges[key][3] ?? 'px';
        input.nextElementSibling.value = value + (unit === '%' ? '%' : ' px');
        input.style.setProperty('--cs-progress', 100 * (value - input.min) / (input.max - input.min) + '%');
    }
    if (input.type === 'color') input.previousElementSibling.value = value.toUpperCase();
}

export async function mountStudio(context, settings, change) {
    const folder = new URL('.', import.meta.url).pathname.split('/').at(-2);
    const html = await context.renderExtensionTemplateAsync('third-party/' + folder, 'settings');
    const template = document.createElement('template');
    template.innerHTML = html;
    const drawer = template.content.querySelector('#cs-drawer');
    const dialog = document.createElement('dialog');
    dialog.id = 'cs-dialog';
    dialog.setAttribute('aria-labelledby', 'cs-title');
    // SillyTavern closes unpinned drawers on pointer presses outside them.
    // Keep the native drawer open while interacting with our modal.
    for (const type of ['mousedown', 'touchstart']) {
        dialog.addEventListener(type, event => event.stopPropagation());
    }
    dialog.append(template.content.querySelector('.cs-studio'));
    const $ = selector => dialog.querySelector(selector);
    const all = selector => Array.from(dialog.querySelectorAll(selector));
    const { example, result, warning } = buildFields(dialog);
    example.value = sample(settings.flow);
    const fields = all('[data-cs-key]');
    const switches = [drawer.querySelector('[data-cs-enable]'), $('[data-cs-enable]')];
    const screen = $('.cs-screen');
    const stage = $('.cs-stage');
    const library = $('[data-cs-library]');
    const status = $('[data-cs-status]');
    const remove = $('[data-cs-delete]');
    const save = $('[data-cs-save]');
    const isRuby = () => settings.flow === 'ruby';
    const styleKey = () => isRuby() ? 'reading' : 'style';
    const active = () => settings[styleKey()];
    const saved = () => isRuby() ? settings.savedReadings : settings.saved;
    const firstPage = () => isRuby() ? 'reading' : 'layout';
    const media = matchMedia(mobile);
    const galleryTab = button('样式');
    galleryTab.dataset.csPage = 'gallery';
    $('nav').prepend(galleryTab);
    function go(page) {
        dialog.dataset.csTab = page;
        for (const tab of all('[data-cs-page]')) tab.setAttribute('aria-pressed', tab.dataset.csPage === page);
        for (const panel of all('[data-cs-panel]')) panel.hidden = panel.dataset.csPanel !== page;
        $('.cs-fields').scrollTop = 0;
        $('.cs-gallery').scrollTop = 0;
        $('.cs-look').scrollTop = 0;
    }
    for (const tab of all('[data-cs-page]')) tab.onclick = () => go(tab.dataset.csPage);
    function showMode() {
        const ruby = isRuby();
        dialog.dataset.csFlow = settings.flow;
        for (const tab of all('[data-cs-mode]')) tab.setAttribute('aria-pressed', tab.dataset.csMode === settings.flow);
        for (const page of ['layout', 'font', 'reading', 'rubyFont']) {
            $('[data-cs-page="' + page + '"]').hidden = ['reading', 'rubyFont'].includes(page) !== ruby;
        }
        $('[data-cs-gallery-title]').textContent = ruby ? '注音样式' : '字幕样式';
        $('[data-cs-reset]').lastChild.textContent = ruby ? ' 恢复默认注音' : ' 恢复默认样式';
        nameForm.hidden = true;
        nameInput.value = '';
        status.textContent = '';
        go(media.matches ? 'gallery' : firstPage());
        showPresets();
        sync();
        refreshLibrary();
        testSample();
    }
    const resize = () => {
        if (!media.matches && dialog.dataset.csTab === 'gallery') go(firstPage());
    };

    for (const scene of all('[data-cs-scene]')) {
        scene.onclick = () => {
            screen.dataset.csLight = scene.dataset.csScene;
            for (const b of all('[data-cs-scene]')) b.setAttribute('aria-pressed', b === scene);
        };
    }
    function testSample() {
        const pairs = parseDialogue(example.value, settings.rules);
        const { invalid } = parseTemplates(settings.rules.templates);
        warning.textContent = invalid.length ? '第 ' + invalid.join('、') + ' 行模板无效，已跳过。' : '';
        result.textContent = pairs.length ? '识别到 ' + pairs.length + ' 组 · ' + pairs[0].format : '还没有识别到完整的双语台词。试映使用默认示例。';
        stage.textContent = pairs.length ? example.value : sample(settings.flow);
        decorate(stage, pairs.length ? settings : { ...settings, rules: {} });
    }
    example.oninput = testSample;
    const builtins = () => isRuby() ? readingPresets : presets;
    function presetStyle(style) {
        if (!isRuby()) return style;
        const { primary, marks, noteSize, notePosition } = settings.reading;
        return { ...style, primary, marks, noteSize, notePosition };
    }
    function showPresets() {
        $('.cs-presets').replaceChildren(...builtins().map(({ name, style }) => {
            const b = button('', 'cs-preset');
            b.setAttribute('aria-label', name);
            const mini = element('span', 'cs-mini');
            mini.setAttribute('aria-hidden', 'true');
            const reading = isRuby() ? { ...style, marks: false } : null;
            applyStyle(mini, isRuby() ? settings.style : style, reading ?? defaultReading);
            const cue = makeCue({ translation: '远方', source: 'Far away' }, style.order, reading);
            const line = element('span', 'cs-mini-line');
            line.append(cue);
            mini.append(line);
            b.append(mini, element('span', 'cs-name', name));
            b.onclick = () => setStyle(presetStyle(style));
            return b;
        }));
    }
    const equal = item => JSON.stringify(item.style) === JSON.stringify(active());
    function preview() {
        nameInput.setCustomValidity('');
        applyStyle(screen, settings.style, settings.reading);
        const hide = (key, hidden) => {
            $('[data-cs-key="' + key + '"]').closest('.cs-field').hidden = hidden;
        };
        hide('gap', settings.style.order.startsWith('only'));
        hide('noteColor', !settings.reading.noteTint);
        hide('mainColor', !settings.reading.mainTint);
        for (const key of ['padding', 'full', 'edge', 'edgeColor']) hide(key, isRuby());
        for (const prefix of ['tr', 'src']) {
            hide(prefix + 'Scale', settings.style.sizing !== 'relative');
            hide(prefix + 'Size', settings.style.sizing !== 'fixed');
        }
        all('.cs-preset').forEach((b, i) => {
            const style = presetStyle(builtins()[i].style);
            b.setAttribute('aria-pressed', equal({ style }));
            if (isRuby()) b.querySelector('.cs-mini').style.setProperty('--cs-note-position', style.notePosition);
        });
        library.value = String(saved().findIndex(equal));
        remove.disabled = library.value === '-1';
    }
    function refreshLibrary() {
        library.replaceChildren(new Option('我的样式 · ' + saved().length, '-1'),
            ...saved().map((p, i) => new Option(p.name, i)));
        library.options[0].disabled = true;
        $('.cs-shelf').hidden = !saved().length;
        preview();
    }
    function sync() {
        for (const input of fields) {
            const key = input.dataset.csKey;
            syncField(input, active()[key] ?? settings.rules[key] ?? settings.style[key] ?? settings.reading[key] ?? settings[key]);
        }
        for (const input of switches) input.checked = settings.enabled;
    }
    function setStyle(style) {
        settings[styleKey()] = { ...style };
        status.textContent = '';
        sync();
        preview();
        testSample();
        change('style');
    }
    const nameForm = element('form', 'cs-save-box');
    const nameInput = element('input');
    nameInput.type = 'text';
    nameInput.maxLength = 24;
    nameInput.placeholder = '样式名称';
    nameInput.required = true;
    nameInput.setAttribute('aria-label', '新样式名称');
    const submit = button('保存', 'cs-primary');
    submit.type = 'submit';
    const cancel = button('取消', 'cs-link');
    nameForm.append(nameInput, submit, cancel);
    nameForm.hidden = true;
    $('.cs-presets').before(nameForm);
    save.onclick = () => {
        nameForm.hidden = false;
        nameInput.setCustomValidity('');
        status.textContent = '';
        nameInput.focus();
    };
    cancel.onclick = () => {
        nameForm.hidden = true;
        save.focus();
    };
    nameForm.onsubmit = event => {
        event.preventDefault();
        const name = nameInput.value.trim();
        const problem = !name ? '请填写样式名称。' :
            saved().some(p => p.name === name) ? '已有同名样式，请换个名字。' :
            saved().some(equal) ? '已经保存过这套样式。' :
            saved().length >= 20 ? '已保存 20 套，请先删除一套。' : '';
        if (problem) {
            nameInput.setCustomValidity(problem);
            nameInput.reportValidity();
            return;
        }
        saved().push({ name, style: { ...active() } });
        nameInput.value = '';
        nameForm.hidden = true;
        refreshLibrary();
        status.textContent = '已保存「' + name + '」';
        change('saved');
        library.focus();
    };
    nameInput.oninput = () => nameInput.setCustomValidity('');
    library.onchange = () => setStyle(saved()[Number(library.value)].style);
    remove.onclick = () => {
        const index = Number(library.value);
        if (index < 0 || !confirm('删除样式「' + saved()[index].name + '」？当前显示不受影响。')) return;
        saved().splice(index, 1);
        status.textContent = '已删除样式';
        refreshLibrary();
        change('saved');
    };

    for (const mode of all('[data-cs-mode]')) {
        mode.onclick = () => {
            if (mode.dataset.csMode === settings.flow) return;
            if (example.value === sample(settings.flow)) example.value = sample(mode.dataset.csMode);
            settings.flow = mode.dataset.csMode;
            showMode();
            change('style');
        };
    }
    for (const input of fields) {
        const key = input.dataset.csKey;
        input.oninput = () => {
            const value = input.type === 'checkbox' ? input.checked : input.value;
            if (Object.hasOwn(active(), key)) {
                const updated = { ...active(), [key]: typeof active()[key] === 'number' ? Number(value) : value };
                settings[styleKey()] = normalizeStyle(updated, isRuby() ? defaultReading : undefined);
                if (input.type !== 'text') syncField(input, active()[key]);
                preview();
                if (['order', 'primary', 'marks'].includes(key)) testSample();
                status.textContent = '';
                change('style');
            } else {
                if (key === 'includeUser') settings.includeUser = value;
                else settings.rules[key] = value;
                testSample();
                change('rules');
            }
        };
        if (input.type === 'text') input.onblur = () => syncField(input, settings.style[key]);
    }
    for (const toggle of switches) {
        toggle.onchange = () => {
            settings.enabled = toggle.checked;
            for (const item of switches) item.checked = settings.enabled;
            change('enabled');
        };
    }
    $('[data-cs-reset]').onclick = () => setStyle(isRuby() ? defaultReading : presets[0].style);
    $('[data-cs-close]').onclick = () => dialog.close();
    dialog.onclose = () => {
        nameForm.hidden = true;
        nameInput.value = '';
        status.textContent = '';
        $('.cs-gallery').scrollTop = 0;
        $('.cs-fields').scrollTop = 0;
        $('.cs-look').scrollTop = 0;
        example.value = sample(settings.flow);
        testSample();
    };
    const alignPreview = () => alignReadings(dialog);
    drawer.querySelector('[data-cs-open]').onclick = () => {
        dialog.showModal();
        alignPreview();
    };
    const header = drawer.querySelector('.inline-drawer-header');
    const arrow = header.querySelector('.inline-drawer-icon');
    const state = new MutationObserver(() => header.setAttribute('aria-expanded', arrow.classList.contains('up')));
    state.observe(arrow, { attributes: true, attributeFilter: ['class'] });
    header.onkeydown = e => {
        if (e.target === header && (e.key === ' ' || e.key === 'Enter')) {
            e.preventDefault();
            header.click();
        }
    };
    showMode();
    media.addEventListener('change', resize);
    document.fonts.addEventListener('loadingdone', alignPreview);
    document.querySelector('#extensions_settings2, #extensions_settings').append(drawer);
    document.body.append(dialog);
    return () => {
        state.disconnect();
        media.removeEventListener('change', resize);
        document.fonts.removeEventListener('loadingdone', alignPreview);
        dialog.close();
        dialog.remove();
        drawer.remove();
    };
}

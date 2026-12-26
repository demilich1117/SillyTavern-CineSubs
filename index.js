import { loadSettings, storeSettings } from './settings.js';
import { watchChat } from './renderer.js';
import { mountStudio } from './studio.js';

const key = 'cineSubs';
const getContext = () => SillyTavern.getContext();
let session;

async function start() {
    if (session || document.getElementById('cs-drawer')) return;
    const context = getContext();
    const settings = loadSettings(context.extensionSettings[key]);
    const chat = watchChat(document.getElementById('chat'), settings, getContext);
    session = chat;
    try {
        const unmount = await mountStudio(context, settings, kind => {
            if (kind === 'style') chat.updateStyle();
            else if (kind !== 'saved') chat.refresh();
            const now = getContext();
            now.extensionSettings[key] = storeSettings(now.extensionSettings[key], settings);
            now.saveSettingsDebounced();
        });
        if (session !== chat) unmount();
        else session.unmount = unmount;
    } catch (error) {
        chat.destroy();
        session = undefined;
        console.error('[CineSubs] 初始化失败', error);
    }
}

export function shutdown() {
    const { eventSource, eventTypes } = getContext();
    eventSource.removeListener(eventTypes.APP_READY, start);
    session?.unmount?.();
    session?.destroy();
    session = undefined;
}

const { eventSource, eventTypes } = getContext();
eventSource.on(eventTypes.APP_READY, start);

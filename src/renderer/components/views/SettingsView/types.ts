export enum SettingsMenuItem {
    General = '/general',
    Engine = '/engine',
    Appearance = '/appearance',
    // Legacy route: now an alias for TTSEngines (kept for deep links)
    ExternalServices = '/external-services',
    OCR = '/ocr',
    TTSBrowseVoices = '/browse-voices',
    TTSPreferredVoices = '/preferred-voices',
    TTSEngines = '/engines',
    // Per-engine page; the full route is `/tts-engine/<engine key>`
    TTSEngine = '/tts-engine',
    TTSMoreOptions = '/more-options',
}

export const SettingsMenuItems = Object.values(SettingsMenuItem).filter(
    (item) => typeof item === 'string'
)

/** Section key of the preferred voices page of one language family (e.g. 'en') */
export const preferredVoicesSection = (lang: string) =>
    `${SettingsMenuItem.TTSPreferredVoices}/${lang}`

/** Section key of the settings page of one TTS engine (e.g. 'google') */
export const ttsEngineSection = (engineKey: string) =>
    `${SettingsMenuItem.TTSEngine}/${engineKey}`

// Display names for the cloud engines, used until the engine reports them
export const ttsEngineFallbackNames: { [engineKey: string]: string } = {
    aws: 'Amazon Polly',
    azure: 'Azure',
    google: 'Google',
}

import { TtsVoice } from 'shared/types/ttsConfig'
import { primaryLang } from 'shared/ttsVoiceSelection'
import { voicesTransliterations } from './BrowseVoices/voiceTransliterations'

// the language family of a language code (e.g. 'en' for 'en-US')
export const getLang = primaryLang

export const sameVoice = (a: TtsVoice, b: TtsVoice) =>
    a.engine === b.engine && a.name === b.name

export const voiceDisplayName = (v: TtsVoice) =>
    voicesTransliterations[v.name] ?? v.name

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' })
export const languageName = (code: string) => {
    try {
        return languageNames.of(code) ?? code
    } catch {
        return code
    }
}

/** Make `voice` the only default for a language, or none if undefined */
export const withDefault = (
    defaultVoices: TtsVoice[],
    lang: string,
    voice: TtsVoice | undefined
) => [
    ...defaultVoices.filter((v) => getLang(v.lang) !== lang),
    ...(voice ? [voice] : []),
]

/** Language families that have preferred voices, sorted by name */
export const preferredLanguages = (preferredVoices: TtsVoice[]) =>
    Array.from(new Set(preferredVoices.map((v) => getLang(v.lang)))).sort(
        (a, b) => languageName(a).localeCompare(languageName(b))
    )

import { TtsVoice } from 'shared/types/ttsConfig'
import { formatGenderAgePart, parseGenderAge } from 'shared/utils'
import { voicesTransliterations } from './BrowseVoices/voiceTransliterations'

// the language family of a language code (e.g. 'en' for 'en-US')
export function getLang(code: string) {
    const trimmed = (code ?? '').trim()
    const idxOfDash = trimmed.indexOf('-')
    return trimmed.slice(0, idxOfDash == -1 ? undefined : idxOfDash)
}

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

// Default voices are chosen per language family and gender (#236): a
// language can have e.g. one default female and one default male voice.
export const genderOf = (v: TtsVoice) => parseGenderAge(v.gender).gender

const genderOrder = ['female', 'male', 'neutral', 'unknown']
export const sortGenders = (genders: string[]) =>
    [...genders].sort(
        (a, b) =>
            (genderOrder.indexOf(a) + 1 || 99) -
                (genderOrder.indexOf(b) + 1 || 99) || a.localeCompare(b)
    )

export const genderLabel = (gender: string) =>
    gender === 'unknown' ? 'Unknown gender' : formatGenderAgePart(gender)

export const defaultVoiceFor = (
    defaultVoices: TtsVoice[],
    lang: string,
    gender: string
) =>
    defaultVoices.find(
        (v) => getLang(v.lang) === lang && genderOf(v) === gender
    )

/** Make `voice` the default for its language and gender */
export const withDefault = (defaultVoices: TtsVoice[], voice: TtsVoice) => [
    ...defaultVoices.filter(
        (v) =>
            !(
                getLang(v.lang) === getLang(voice.lang) &&
                genderOf(v) === genderOf(voice)
            )
    ),
    voice,
]

/** Remove the default for a language and gender */
export const withoutDefault = (
    defaultVoices: TtsVoice[],
    lang: string,
    gender: string
) =>
    defaultVoices.filter(
        (v) => !(getLang(v.lang) === lang && genderOf(v) === gender)
    )

/** Language families that have preferred voices, sorted by name */
export const preferredLanguages = (preferredVoices: TtsVoice[]) =>
    Array.from(new Set(preferredVoices.map((v) => getLang(v.lang)))).sort(
        (a, b) => languageName(a).localeCompare(languageName(b))
    )

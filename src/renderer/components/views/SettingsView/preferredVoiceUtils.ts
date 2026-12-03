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

// Display order of genders; any other gender comes after these
const genderOrder = ['female', 'male', 'neutral', 'unknown']

const genderRank = (gender: string) => {
    const index = genderOrder.indexOf(gender)
    return index === -1 ? genderOrder.length : index
}

/** Sort genders in display order, then other genders alphabetically */
export const sortGenders = (genders: string[]) =>
    [...genders].sort((a, b) => {
        const byRank = genderRank(a) - genderRank(b)
        return byRank !== 0 ? byRank : a.localeCompare(b)
    })

// The default of unspecified gender (stored with gender "*") can be any
// voice. It is used when there is no default for the requested gender.
export const UNSPECIFIED = 'unknown' // genderOf() of gender "*"
export const asUnspecified = (v: TtsVoice): TtsVoice => ({ ...v, gender: '*' })

export const genderLabel = (gender: string) =>
    gender === UNSPECIFIED ? 'Unspecified' : formatGenderAgePart(gender)

export const defaultVoiceFor = (
    defaultVoices: TtsVoice[],
    lang: string,
    gender: string
) =>
    defaultVoices.find(
        (v) => !v.dialect && getLang(v.lang) === lang && genderOf(v) === gender
    )

/** Make `voice` the default for its language and gender */
export const withDefault = (defaultVoices: TtsVoice[], voice: TtsVoice) => [
    ...defaultVoices.filter(
        (v) =>
            !(
                !v.dialect &&
                getLang(v.lang) === getLang(voice.lang) &&
                genderOf(v) === genderOf(voice)
            )
    ),
    { ...voice, dialect: undefined },
]

/** Remove the default for a language and gender */
export const withoutDefault = (
    defaultVoices: TtsVoice[],
    lang: string,
    gender: string
) =>
    defaultVoices.filter(
        (v) => !(!v.dialect && getLang(v.lang) === lang && genderOf(v) === gender)
    )

// Dialect defaults: a voice of a dialect (e.g. en-GB) can be the default for
// that dialect and gender, overriding the language default there.
export const dialectDefaultFor = (
    defaultVoices: TtsVoice[],
    dialect: string,
    gender: string
) =>
    defaultVoices.find((v) => v.dialect === dialect && genderOf(v) === gender)

/** Make `voice` the default for its own dialect and its gender */
export const withDialectDefault = (
    defaultVoices: TtsVoice[],
    voice: TtsVoice
) => [
    ...defaultVoices.filter(
        (v) => !(v.dialect === voice.lang && genderOf(v) === genderOf(voice))
    ),
    { ...voice, dialect: voice.lang },
]

/** Remove the default for a dialect and gender */
export const withoutDialectDefault = (
    defaultVoices: TtsVoice[],
    dialect: string,
    gender: string
) =>
    defaultVoices.filter(
        (v) => !(v.dialect === dialect && genderOf(v) === gender)
    )

/** Language families that have preferred voices, sorted by name */
export const preferredLanguages = (preferredVoices: TtsVoice[]) =>
    Array.from(new Set(preferredVoices.map((v) => getLang(v.lang)))).sort(
        (a, b) => languageName(a).localeCompare(languageName(b))
    )

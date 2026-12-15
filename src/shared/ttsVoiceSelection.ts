import { TtsVoice } from './types/ttsConfig'

// Which voices the TTS config lists, and which one of them reads a text.
// Follows the engine's VoiceManager.

type Voices = { preferredVoices: TtsVoice[]; defaultVoices: TtsVoice[] }
export type VoiceEntry = TtsVoice & { priority: number }

/** The first part of a language code, e.g. 'en' for 'en-US' */
export const primaryLang = (code: string) => (code ?? '').trim().split('-')[0]

const sameVoice = (a: TtsVoice, b: TtsVoice) =>
    a.engine === b.engine && a.name === b.name

/**
 * The preferred voice that is the default for a language (e.g. 'en').
 * Snapshots of 1.13 could save several per language, by gender and dialect:
 * the first one for the whole language counts.
 */
export function defaultVoiceFor(
    { preferredVoices, defaultVoices }: Voices,
    lang: string
): TtsVoice | undefined {
    for (const d of defaultVoices) {
        if (d.dialect || primaryLang(d.lang) !== lang) continue
        const voice = preferredVoices.find((p) => sameVoice(p, d))
        if (voice) return voice
    }
    return undefined
}

/**
 * The entries of the TTS config: each preferred voice for its own dialect.
 * A default voice is also listed for its whole language, with a higher
 * priority.
 */
export function voiceEntries(voices: Voices): VoiceEntry[] {
    return voices.preferredVoices.flatMap((v) => {
        const lang = primaryLang(v.lang)
        const isDefault = defaultVoiceFor(voices, lang) === v
        const own = { ...v, priority: isDefault ? 2 : 1 }
        return isDefault && v.lang !== lang ? [own, { ...own, lang }] : [own]
    })
}

// One alternative of a CSS voice-family value, e.g. `child female "Alice"`
type VoiceFamily = {
    name?: string // of a voice or a TTS engine
    age?: string
    gender?: string
    variant?: number // e.g. 2 for the second match
}
const AGES = ['child', 'young', 'old']
const GENDERS = ['male', 'female', 'neutral']

/** Parse a CSS voice-family value. Null if it isn't valid. */
export function parseVoiceFamily(value: string): VoiceFamily[] | null {
    const token =
        /\s*(?:"([^"]*)"|'([^']*)'|(\d+)(?![\w-])|(-?[_a-z\u0080-￿][\w\u0080-￿-]*)|(,))\s*/iy
    let families: VoiceFamily[] = [{}]
    while (token.lastIndex < value.length) {
        const match = token.exec(value)
        if (!match) return null
        const [, quoted1, quoted2, number, word, comma] = match
        const f = families[families.length - 1]
        const keyword = word?.toLowerCase()
        if (comma) {
            families.push({})
        } else if (f.name !== undefined) {
            return null // nothing can follow a name
        } else if (number) {
            if (!f.gender || f.variant || Number(number) < 1) return null
            f.variant = Number(number)
        } else if (!f.gender && !f.age && AGES.includes(keyword)) {
            f.age = keyword
        } else if (!f.gender && GENDERS.includes(keyword)) {
            f.gender = keyword
        } else {
            f.name = word ?? quoted1 ?? quoted2
        }
    }
    if (families.some((f) => Object.keys(f).length === 0)) return null

    // Old syntax: `engine, gender, age` is one alternative, not three
    const isOldSyntax =
        families.length > 1 &&
        families.every((f) => Object.keys(f).length === 1) &&
        new Set(families.map((f) => Object.keys(f)[0])).size === families.length
    if (isOldSyntax) families = [Object.assign({}, ...families)]

    // An age without a gender means male, then female
    return families.flatMap((f) =>
        f.age && !f.gender
            ? [
                  { ...f, gender: 'male' },
                  { ...f, gender: 'female' },
              ]
            : [f]
    )
}

const ANY_GENDER = '*'
const normalGender = (gender: string) => {
    const g = (gender ?? '').toLowerCase()
    if (g === 'neutral') return ANY_GENDER
    return g === 'male' || g === 'female' ? `${g}-adult` : g
}

// The engine has no separate young voices, and (a bug in VoiceInfo.java,
// "eldery") ignores the gender when the age is old
const requestedGender = ({ gender, age }: VoiceFamily) => {
    if (!gender || (age === 'old' && gender !== 'neutral')) return undefined
    if (age === 'child' && gender !== 'neutral') return `${gender}-child`
    return normalGender(gender)
}

const langMatches = (range: string, lang: string) =>
    range === '*' || lang === range || lang.startsWith(range + '-')

/** The voices for a text, best first (VoiceManager.findAvailableVoices) */
function rankVoices(
    entries: VoiceEntry[], // sorted
    textLang: string,
    families: VoiceFamily[],
    engineNames: Map<string, string>
): TtsVoice[] {
    const lang = textLang.toLowerCase()
    const langs = [lang, primaryLang(lang), 'mul']
    const exact: VoiceEntry[] = []
    const others: VoiceEntry[] = []
    const add = (list: VoiceEntry[], v: VoiceEntry) => {
        if (!list.some((o) => sameVoice(o, v))) list.push(v)
    }
    for (const family of families.length ? families : [{} as VoiceFamily]) {
        const engine = engineNames.get(family.name?.toLowerCase())
        const name = engine ? undefined : family.name
        const gender = requestedGender(family)

        let found: VoiceEntry[] = []
        // relax the gender first, then the engine
        for (const e of engine ? [engine, undefined] : [undefined])
            for (const g of gender ? [gender, undefined] : [undefined])
                for (const l of langs)
                    for (const v of entries)
                        if (
                            langMatches(v.lang, l) &&
                            (!e || v.engine.toLowerCase() === e) &&
                            (!g || v.gender === g || v.gender === ANY_GENDER)
                        )
                            add(found, v)
        if (name)
            found = [
                ...found.filter((v) => v.name === name),
                ...found.filter((v) => v.name !== name),
            ]

        let allExact = true
        found.forEach((v, i) => {
            allExact =
                allExact &&
                (!engine || v.engine.toLowerCase() === engine) &&
                (!name || v.name.toLowerCase() === name.toLowerCase()) &&
                entries.some(
                    (e) =>
                        sameVoice(e, v) &&
                        langMatches(e.lang, lang) &&
                        (!gender ||
                            e.gender === gender ||
                            e.gender === ANY_GENDER)
                )
            const wanted = !family.variant || family.variant === i + 1
            add(allExact && wanted ? exact : others, v)
        })
    }
    return [...exact, ...others]
}

/**
 * The voice that reads text in `textLang`, optionally with a CSS
 * voice-family. Undefined if that depends on the order in which the engine
 * lists its own voices, which we don't know.
 */
export function voiceForText(
    voices: Voices,
    availableVoices: TtsVoice[],
    textLang: string,
    families: VoiceFamily[] = [],
    engineDisplayNames: { [engine: string]: string } = {}
): TtsVoice | undefined {
    const engineNames = new Map<string, string>()
    for (const { engine } of availableVoices) {
        const id = engine.toLowerCase()
        engineNames.set(id, id)
        const displayName = engineDisplayNames[engine]
        if (displayName) engineNames.set(displayName.toLowerCase(), id)
    }
    const lang = primaryLang(textLang).toLowerCase()
    const normalize = (v: VoiceEntry): VoiceEntry => ({
        ...v,
        lang: v.lang.toLowerCase().replace(/^mul$/, '*'),
        gender: normalGender(v.gender),
    })
    const relevant = (v: VoiceEntry) =>
        v.lang === '*' || primaryLang(v.lang) === lang

    // The engine also lists its own voices, with a lower priority, for their
    // dialect and (lower still) for their whole language
    const own = availableVoices
        .flatMap((v) => v.lang.split(/[\s,]+/).map((l) => ({ ...v, lang: l })))
        .map((v) => normalize({ ...v, priority: 0 }))
        .filter(relevant)
    const configured = voiceEntries(voices)
        .filter((v) => availableVoices.some((a) => sameVoice(a, v)))
        .map(normalize)
        .filter(relevant)
    const specificity = (v: VoiceEntry) =>
        v.lang === '*' ? 0 : v.lang.split('-').length
    const choose = (ownVoices: VoiceEntry[]) =>
        rankVoices(
            [
                ...ownVoices,
                ...ownVoices
                    .filter((v) => v.lang !== '*' && v.lang !== lang)
                    .map((v) => ({ ...v, lang, priority: -0.1 })),
                ...configured,
            ].sort(
                (a, b) =>
                    b.priority - a.priority || specificity(b) - specificity(a)
            ),
            textLang,
            families,
            engineNames
        )[0]

    // Only give an answer that doesn't depend on the order
    const half = Math.ceil(own.length / 2)
    const answers = [
        own,
        [...own].reverse(),
        [...own.slice(half), ...own.slice(0, half)],
    ].map(choose)
    const [first] = answers
    if (!first || !answers.every((a) => sameVoice(a, first))) return undefined
    return availableVoices.find((v) => sameVoice(v, first))
}

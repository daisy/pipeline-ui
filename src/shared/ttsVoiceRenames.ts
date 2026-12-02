import { TtsConfig, TtsVoice } from 'shared/types/ttsConfig'

const sameVoice = (a: TtsVoice, b: TtsVoice) =>
    a.engine === b.engine && a.name === b.name

/**
 * Find the current voice for a saved voice whose name has changed since it
 * was saved. macOS, for example, renamed "Samantha" to
 * "Samantha (English (US))", which left saved voices unavailable.
 *
 * A voice matches when it has the same engine and its name is the saved
 * name followed by a parenthesized suffix. If several match, the one with
 * the same language wins; if that is still ambiguous, nothing is returned.
 */
export function findRenamedVoice(
    saved: TtsVoice,
    voices: TtsVoice[]
): TtsVoice | undefined {
    if (voices.some((v) => sameVoice(v, saved))) return undefined
    const prefix = saved.name + ' ('
    let candidates = voices.filter(
        (v) =>
            v.engine === saved.engine &&
            v.name.startsWith(prefix) &&
            v.name.endsWith(')')
    )
    if (candidates.length > 1)
        candidates = candidates.filter((v) => v.lang === saved.lang)
    return candidates.length === 1 ? candidates[0] : undefined
}

/**
 * Update the names of saved voices that the engine now reports under a new
 * name. Returns null when nothing changed.
 */
export function updateRenamedVoices(
    ttsConfig: TtsConfig,
    voices: TtsVoice[]
): { ttsConfig: TtsConfig; renames: Array<[string, string]> } | null {
    if (!ttsConfig || !voices?.length) return null
    const renames: Array<[string, string]> = []
    const update = (list: TtsVoice[]) => {
        const result: TtsVoice[] = []
        for (const saved of list ?? []) {
            const current = findRenamedVoice(saved, voices)
            const voice = current ? { ...saved, name: current.name } : saved
            if (current && !renames.some(([from]) => from === saved.name))
                renames.push([saved.name, current.name])
            // the renamed voice may already be in the list
            if (
                !result.some(
                    (v) =>
                        sameVoice(v, voice) &&
                        v.dialect === voice.dialect &&
                        v.gender === voice.gender
                )
            )
                result.push(voice)
        }
        return result
    }
    const preferredVoices = update(ttsConfig.preferredVoices)
    const defaultVoices = update(ttsConfig.defaultVoices)
    if (renames.length === 0) return null
    return {
        ttsConfig: { ...ttsConfig, preferredVoices, defaultVoices },
        renames,
    }
}

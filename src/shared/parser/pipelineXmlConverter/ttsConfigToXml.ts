import { TtsConfig, TtsVoice } from 'shared/types/ttsConfig'

// return the first part of the language code (e.g. 'en' for 'en-US')
// or return the whole thing if there is no dash
let getLang = (str) => {
    let trimmed = str.trim()
    let idxOfDash = trimmed.indexOf('-')
    return str.slice(0, idxOfDash == -1 ? undefined : idxOfDash)
}
function ttsConfigToXml(ttsConfig: TtsConfig): string {
    type Entry = TtsVoice & { priority: number }
    // one entry per voice, language and gender, with the highest priority
    const entries = new Map<string, Entry>()
    const add = (
        v: TtsVoice,
        lang: string,
        gender: string,
        priority: number
    ) => {
        const key = [v.engine, v.name, lang, gender].join('|')
        const prev = entries.get(key)
        if (!prev || prev.priority < priority) {
            entries.set(key, { ...v, lang, gender, priority })
        }
    }
    const isPreferred = (v: TtsVoice) =>
        ttsConfig.preferredVoices.some(
            (p) => p.engine === v.engine && p.name === v.name
        )
    // Defaults of unspecified gender (gender "*") are no longer offered: a
    // "*" entry makes the voice match every gender, so ignore old ones
    const defaults = ttsConfig.defaultVoices
        .filter(isPreferred)
        .filter((v) => v.gender !== '*')

    // Preferred voices, for their own dialect and gender
    ttsConfig.preferredVoices.forEach((v) => add(v, v.lang, v.gender, 1))
    // Defaults, with the gender they were chosen for (which can differ from
    // the voice's own). A language default is written for the bare language
    // (e.g. "en"), so it reads every dialect. A dialect default is written
    // for its dialect, so it wins over the language default there.
    defaults.forEach((v) => add(v, v.dialect ?? getLang(v.lang), v.gender, 2))

    let xmlString = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
  <config>
    ${Array.from(entries.values())
        .map(
            (v) => `
            <voice engine="${v.engine}" name="${v.name}" lang="${v.lang}" gender="${v.gender}" priority="${v.priority}"/>`
        )
        .join('')}
  </config>`
    return xmlString
}

export { ttsConfigToXml }

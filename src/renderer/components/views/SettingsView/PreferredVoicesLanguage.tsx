import { useEffect, useRef, useState } from 'react'
import { TtsVoice } from 'shared/types/ttsConfig'
import { PauseIcon, PlayIcon, X } from 'renderer/components/Widgets/SvgIcons'
import { formatGenderAgePart, parseGenderAge } from 'shared/utils'
import { fetchVoicePreviewObjectUrl } from './voicePreview'
import { SettingsMenuItem } from './types'
import {
    defaultVoiceFor,
    dialectDefaultFor,
    genderLabel,
    genderOf,
    getLang,
    languageName,
    sameVoice,
    sortGenders,
    UNKNOWN_GENDER,
    voiceDisplayName,
    withDefault,
    withDialectDefault,
    withoutDefault,
    withoutDialectDefault,
} from './preferredVoiceUtils'

/**
 * The preferred voices of one language family (e.g. all English dialects),
 * with one default voice per gender (#236).
 */
export function PreferredVoicesLanguage({
    lang,
    userPreferredVoices,
    userDefaultVoices,
    ttsVoices,
    ttsEnginesStates,
    onChangeDefaultVoices,
    onChangePreferredVoices,
    onChangePreferredAndDefaultVoices,
    onSelectSection,
}: {
    lang: string // language family code, e.g. 'en'
    userPreferredVoices: TtsVoice[]
    userDefaultVoices: TtsVoice[]
    ttsVoices: TtsVoice[] | null
    ttsEnginesStates: { [engine: string]: { name?: string } }
    onChangeDefaultVoices: (voices: TtsVoice[]) => void
    onChangePreferredVoices: (voices: TtsVoice[]) => void
    onChangePreferredAndDefaultVoices: (
        preferred: TtsVoice[],
        defaults: TtsVoice[]
    ) => void
    onSelectSection: (section: string) => void
}) {
    const langName = languageName(lang)
    const voices = userPreferredVoices
        .filter((v) => getLang(v.lang) == lang)
        .sort((a, b) => voiceDisplayName(a).localeCompare(voiceDisplayName(b)))
    // a column for female, male and any other known gender of the preferred
    // voices
    const genders = sortGenders(
        Array.from(new Set(['female', 'male', ...voices.map(genderOf)]))
    ).filter((g) => g !== UNKNOWN_GENDER)
    // Any voice can be the default for any gender (e.g. a woman's voice for
    // a boy): the default is saved with the gender it was chosen for.
    const asDefaultFor = (v: TtsVoice, gender: string): TtsVoice => {
        const { age } = parseGenderAge(v.gender)
        return {
            ...v,
            gender: age && age !== 'unknown' ? `${gender}-${age}` : gender,
        }
    }
    // Voice names without the language some engines add, e.g. "Samantha"
    // for "Samantha (English (US))", unless two voices would look the same
    const shortName = (v: TtsVoice) =>
        voiceDisplayName(v).replace(/\s*\((?:[^()]|\([^()]*\))*\)\s*$/, '')
    const optionLabel = (v: TtsVoice) => {
        const short = shortName(v)
        const name = voices.some(
            (o) => !sameVoice(o, v) && shortName(o) === short
        )
            ? voiceDisplayName(v)
            : short
        return `${name} (${formatGenderAgePart(genderOf(v)).toLowerCase()})`
    }
    // dialects (e.g. en-GB) that have preferred voices
    const dialects = Array.from(new Set(voices.map((v) => v.lang)))
        .filter((d) => d !== lang)
        .sort((a, b) => languageName(a).localeCompare(languageName(b)))
    // The voice the engine would use for each row (language or dialect) and
    // gender, with the current settings. Undefined while it's being asked.
    const usedKey = (rowLang: string, gender: string) => `${rowLang}|${gender}`
    const [usedVoices, setUsedVoices] = useState<{
        [key: string]: TtsVoice | null
    }>({})
    const usedQueries = [lang, ...dialects].flatMap((rowLang) =>
        genders.map((gender) => ({ lang: rowLang, gender }))
    )
    const usedQueriesKey = usedQueries
        .map((q) => usedKey(q.lang, q.gender))
        .join(',')
    useEffect(() => {
        let cancelled = false
        setUsedVoices({})
        const config = {
            preferredVoices: userPreferredVoices,
            defaultVoices: userDefaultVoices,
        }
        // one at a time: the first call can take a while in the engine
        ;(async () => {
            for (const query of usedQueries) {
                let voice: TtsVoice | null = null
                try {
                    voice = await window.App.fetchSelectedVoice(query, config)
                } catch {
                    // shown as "No voice found"
                }
                if (cancelled) return
                setUsedVoices((prev) => ({
                    ...prev,
                    [usedKey(query.lang, query.gender)]: voice,
                }))
            }
        })()
        return () => {
            cancelled = true
        }
    }, [usedQueriesKey, userPreferredVoices, userDefaultVoices])
    const usedId = (rowLang: string, gender: string) =>
        `voice-used-${rowLang}-${gender}`
    const usedVoiceText = (rowLang: string, gender: string) => {
        const key = usedKey(rowLang, gender)
        if (!(key in usedVoices)) return 'Checking which voice is used…'
        const v = usedVoices[key]
        if (!v) return 'No voice found'
        const engine = ttsEnginesStates?.[v.engine]?.name ?? v.engine
        return `Uses ${voiceDisplayName(v)} (${engine})`
    }
    const usedVoice = (rowLang: string, gender: string) => (
        <span
            className="voice-used"
            id={usedId(rowLang, gender)}
            aria-live="polite"
        >
            {usedVoiceText(rowLang, gender)}
        </span>
    )
    const liveVoice = (v: TtsVoice) => ttsVoices?.find((lv) => sameVoice(lv, v))
    const isAvailable = (v: TtsVoice) => !ttsVoices || !!liveVoice(v)

    const remove = (voice: TtsVoice) => {
        const preferred = userPreferredVoices.filter(
            (v) => !sameVoice(v, voice)
        )
        if (userDefaultVoices.some((v) => sameVoice(v, voice))) {
            onChangePreferredAndDefaultVoices(
                preferred,
                userDefaultVoices.filter((v) => !sameVoice(v, voice))
            )
        } else {
            onChangePreferredVoices(preferred)
        }
        // the last voice of this language is gone: back to the overview
        if (voices.length == 1) {
            onSelectSection(SettingsMenuItem.TTSPreferredVoices)
        }
    }

    // Voice previews
    const audioRef = useRef<HTMLAudioElement>(null)
    const objectUrlRef = useRef<string | null>(null)
    const [playingKey, setPlayingKey] = useState<string | null>(null)
    const [loadingKey, setLoadingKey] = useState<string | null>(null)
    const keyOf = (v: TtsVoice) => `${v.engine}-${v.name}`
    const stopPreview = () => {
        const audio = audioRef.current
        audio?.pause()
        if (audio) {
            audio.removeAttribute('src')
            audio.load()
        }
        if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current)
            objectUrlRef.current = null
        }
        setPlayingKey(null)
    }
    useEffect(() => () => stopPreview(), [])
    useEffect(() => stopPreview(), [lang])
    const togglePreview = async (v: TtsVoice) => {
        const key = keyOf(v)
        const previewUrl = liveVoice(v)?.preview ?? v.preview
        const audio = audioRef.current
        if (!audio || !previewUrl) return
        if (playingKey === key && !audio.paused) {
            stopPreview()
            return
        }
        stopPreview()
        setLoadingKey(key)
        const objectUrl = await fetchVoicePreviewObjectUrl(previewUrl)
        setLoadingKey(null)
        if (!objectUrl) return
        objectUrlRef.current = objectUrl
        audio.src = objectUrl
        audio.load()
        try {
            await audio.play()
            setPlayingKey(key)
        } catch {
            stopPreview()
        }
    }

    return (
        <div className="tts-preferred-voices tts-preferred-language">
            <h2>{langName}</h2>
            <p>
                These preferred voices are used for {langName} text.{' '}
                <button
                    type="button"
                    className="link"
                    onClick={() =>
                        onSelectSection(SettingsMenuItem.TTSBrowseVoices)
                    }
                >
                    Add voices from Browse Voices
                </button>
            </p>
            <audio ref={audioRef} onEnded={stopPreview} />
            <table>
                <thead>
                    <tr>
                        <th scope="col">Name</th>
                        <th scope="col">Engine</th>
                        <th scope="col">Dialect</th>
                        <th scope="col">Gender</th>
                        <th scope="col">Age</th>
                        <th scope="col">Remove</th>
                    </tr>
                </thead>
                <tbody>
                    {voices.map((v) => {
                        const name = voiceDisplayName(v)
                        const available = isAvailable(v)
                        const previewUrl = liveVoice(v)?.preview ?? v.preview
                        const playing = playingKey === keyOf(v)
                        const loading = loadingKey === keyOf(v)
                        const { gender, age } = parseGenderAge(v.gender)
                        return (
                            <tr
                                key={keyOf(v)}
                                className={available ? '' : 'voice-unavailable'}
                            >
                                <th scope="row" className="voice-name">
                                    <span>
                                        {name}
                                        {!available && (
                                            <span className="unavailable-label">
                                                {' '}
                                                (unavailable)
                                            </span>
                                        )}
                                    </span>
                                    <button
                                        type="button"
                                        className={
                                            loading
                                                ? 'invisible loading'
                                                : 'invisible'
                                        }
                                        disabled={!previewUrl || loading}
                                        aria-label={`${
                                            playing
                                                ? 'Pause preview'
                                                : 'Preview'
                                        } for ${name}`}
                                        onClick={() => togglePreview(v)}
                                    >
                                        {playing ? (
                                            <PauseIcon width="20" height="20" />
                                        ) : (
                                            <PlayIcon width="20" height="20" />
                                        )}
                                    </button>
                                </th>
                                <td>
                                    {ttsEnginesStates?.[v.engine]?.name ??
                                        v.engine}
                                </td>
                                <td>{languageName(v.lang)}</td>
                                <td className="gender">
                                    {formatGenderAgePart(gender)}
                                </td>
                                <td className="age">
                                    {formatGenderAgePart(age)}
                                </td>
                                <td className="remove">
                                    <button
                                        type="button"
                                        className="invisible"
                                        onClick={() => remove(v)}
                                        title={`Remove ${name} from preferred voices`}
                                        aria-label={`Remove ${name} from preferred voices`}
                                    >
                                        <X width={20} height={20} />
                                    </button>
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>

            <section aria-labelledby="default-voices-heading">
                <h3 id="default-voices-heading">Default voices</h3>
                <p className="info">
                    Choose a voice for each gender, for all {langName} or for
                    one dialect. Under each choice is the voice that will read
                    text of that dialect and gender.
                </p>
                <table className="default-voices">
                    <thead>
                        <tr>
                            <td />
                            {genders.map((gender) => (
                                <th scope="col" key={gender}>
                                    {genderLabel(gender)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <th scope="row">All {langName}</th>
                            {genders.map((gender) => {
                                const current = defaultVoiceFor(
                                    userDefaultVoices,
                                    lang,
                                    gender
                                )
                                const options = voices
                                return (
                                    <td key={gender}>
                                        <select
                                            aria-label={`Default ${genderLabel(
                                                gender
                                            ).toLowerCase()} voice for all ${langName}`}
                                            aria-describedby={usedId(
                                                lang,
                                                gender
                                            )}
                                            value={
                                                current ? keyOf(current) : ''
                                            }
                                            onChange={(e) => {
                                                const v = options.find(
                                                    (o) =>
                                                        keyOf(o) ===
                                                        e.target.value
                                                )
                                                onChangeDefaultVoices(
                                                    v
                                                        ? withDefault(
                                                              userDefaultVoices,
                                                              asDefaultFor(
                                                                  v,
                                                                  gender
                                                              )
                                                          )
                                                        : withoutDefault(
                                                              userDefaultVoices,
                                                              lang,
                                                              gender
                                                          )
                                                )
                                            }}
                                        >
                                            <option value="">No default</option>
                                            {options.map((v) => (
                                                <option
                                                    key={keyOf(v)}
                                                    value={keyOf(v)}
                                                >
                                                    {optionLabel(v)}
                                                </option>
                                            ))}
                                        </select>
                                        {usedVoice(lang, gender)}
                                    </td>
                                )
                            })}
                        </tr>
                        {dialects.map((dialect) => {
                            const dialectName = languageName(dialect)
                            return (
                                <tr key={dialect}>
                                    <th scope="row">{dialectName}</th>
                                    {genders.map((gender) => {
                                        // any voice of the language, e.g. a
                                        // British voice for American English
                                        const options = voices
                                        const fallback = `Same as all ${langName}`
                                        const current = dialectDefaultFor(
                                            userDefaultVoices,
                                            dialect,
                                            gender
                                        )
                                        return (
                                            <td key={gender}>
                                                <select
                                                    aria-label={`Default ${genderLabel(
                                                        gender
                                                    ).toLowerCase()} voice for ${dialectName}`}
                                                    aria-describedby={usedId(
                                                        dialect,
                                                        gender
                                                    )}
                                                    value={
                                                        current
                                                            ? keyOf(current)
                                                            : ''
                                                    }
                                                    onChange={(e) => {
                                                        const v = options.find(
                                                            (o) =>
                                                                keyOf(o) ===
                                                                e.target.value
                                                        )
                                                        onChangeDefaultVoices(
                                                            v
                                                                ? withDialectDefault(
                                                                      userDefaultVoices,
                                                                      dialect,
                                                                      asDefaultFor(
                                                                          v,
                                                                          gender
                                                                      )
                                                                  )
                                                                : withoutDialectDefault(
                                                                      userDefaultVoices,
                                                                      dialect,
                                                                      gender
                                                                  )
                                                        )
                                                    }}
                                                >
                                                    <option value="">
                                                        {fallback}
                                                    </option>
                                                    {options.map((v) => (
                                                        <option
                                                            key={keyOf(v)}
                                                            value={keyOf(v)}
                                                        >
                                                            {optionLabel(v)}
                                                        </option>
                                                    ))}
                                                </select>
                                                {usedVoice(dialect, gender)}
                                            </td>
                                        )
                                    })}
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </section>
        </div>
    )
}

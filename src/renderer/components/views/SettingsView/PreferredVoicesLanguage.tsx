import { useEffect, useMemo, useRef, useState } from 'react'
import { TtsVoice } from 'shared/types/ttsConfig'
import { PauseIcon, PlayIcon, X } from 'renderer/components/Widgets/SvgIcons'
import { formatGenderAgePart, parseGenderAge } from 'shared/utils'
import { fetchVoicePreviewObjectUrl } from './voicePreview'
import { SettingsMenuItem } from './types'
import {
    defaultVoiceFor,
    parseVoiceFamily,
    voiceForText,
} from 'shared/ttsVoiceSelection'
import {
    getLang,
    languageName,
    sameVoice,
    voiceDisplayName,
    withDefault,
} from './preferredVoiceUtils'

/**
 * The preferred voices of one language family (e.g. all English dialects),
 * with one default voice for the language (#236).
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
    const liveVoice = (v: TtsVoice) => ttsVoices?.find((lv) => sameVoice(lv, v))
    const isAvailable = (v: TtsVoice) => !ttsVoices || !!liveVoice(v)

    const ttsConfigVoices = {
        preferredVoices: userPreferredVoices,
        defaultVoices: userDefaultVoices,
    }
    const defaultVoice = defaultVoiceFor(ttsConfigVoices, lang)
    // Try out: which voice reads text in a dialect, with a CSS voice-family
    const [textLang, setTextLang] = useState(lang)
    const [voiceFamily, setVoiceFamily] = useState('')
    const dialects = Array.from(
        new Set(
            [...(ttsVoices ?? []), ...voices]
                .map((v) => v.lang)
                .filter((l) => getLang(l) === lang && l !== lang)
        )
    ).sort((a, b) => languageName(a).localeCompare(languageName(b)))
    const readBy = useMemo(() => {
        if (!ttsVoices) return 'Voices are still loading.'
        // also accept a pasted declaration, e.g. "voice-family: female;"
        const value = voiceFamily
            .trim()
            .replace(/^voice-family\s*:/i, '')
            .replace(/;$/, '')
            .trim()
        const families = value ? parseVoiceFamily(value) : []
        if (!families) return 'This is not a valid voice-family value.'
        const engineNames = Object.fromEntries(
            Object.entries(ttsEnginesStates ?? {}).map(([id, engine]) => [
                id,
                engine?.name,
            ])
        )
        return (
            voiceForText(
                {
                    preferredVoices: userPreferredVoices,
                    defaultVoices: userDefaultVoices,
                },
                ttsVoices,
                textLang,
                families,
                engineNames
            ) ?? 'a voice chosen by Pipeline (your settings don’t decide it)'
        )
    }, [
        ttsVoices,
        ttsEnginesStates,
        userPreferredVoices,
        userDefaultVoices,
        textLang,
        voiceFamily,
    ])
    const isPreferred = (v: TtsVoice) => voices.some((p) => sameVoice(p, v))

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

            <section aria-labelledby="default-voice-heading">
                <h3 id="default-voice-heading">Default voice</h3>
                <p className="info" id="default-voice-info">
                    The default voice reads all {langName} text. Without a
                    default, each preferred voice only reads text in its own
                    dialect. A document's CSS can ask for a different voice.
                </p>
                <p>
                    <label htmlFor="default-voice">
                        Default voice for {langName}:
                    </label>
                    <select
                        id="default-voice"
                        aria-describedby="default-voice-info"
                        value={defaultVoice ? keyOf(defaultVoice) : ''}
                        onChange={(e) =>
                            onChangeDefaultVoices(
                                withDefault(
                                    userDefaultVoices,
                                    lang,
                                    voices.find(
                                        (v) => keyOf(v) === e.target.value
                                    )
                                )
                            )
                        }
                    >
                        <option value="">No default</option>
                        {voices.map((v) => (
                            <option key={keyOf(v)} value={keyOf(v)}>
                                {voiceDisplayName(v)}
                            </option>
                        ))}
                    </select>
                </p>
            </section>

            <section aria-labelledby="try-voice-heading">
                <h3 id="try-voice-heading">Which voice will be used?</h3>
                <p>
                    <label htmlFor="text-dialect">Text in</label>
                    <select
                        id="text-dialect"
                        value={textLang}
                        onChange={(e) => setTextLang(e.target.value)}
                    >
                        <option value={lang}>{langName} (no dialect)</option>
                        {dialects.map((d) => (
                            <option key={d} value={d}>
                                {languageName(d)}
                            </option>
                        ))}
                    </select>
                </p>
                <p>
                    <label htmlFor="text-voice-family">
                        with CSS voice-family (optional)
                    </label>{' '}
                    <input
                        id="text-voice-family"
                        type="text"
                        list="voice-family-examples"
                        spellCheck={false}
                        value={voiceFamily}
                        onChange={(e) => setVoiceFamily(e.target.value)}
                    />
                    <datalist id="voice-family-examples">
                        {[
                            'female',
                            'male',
                            'child female',
                            'child male',
                            ...voices.map((v) => `"${v.name}"`),
                        ].map((example) => (
                            <option key={example} value={example} />
                        ))}
                    </datalist>
                </p>
                <p>
                    is read by:{' '}
                    <output htmlFor="default-voice text-dialect text-voice-family">
                        {typeof readBy === 'string' ? (
                            readBy
                        ) : (
                            <>
                                <b>{voiceDisplayName(readBy)}</b>
                                {!isPreferred(readBy) &&
                                    ' (not one of your preferred voices)'}
                            </>
                        )}
                    </output>
                </p>
            </section>
        </div>
    )
}

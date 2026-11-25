import { useEffect, useRef, useState } from 'react'
import { TtsVoice } from 'shared/types/ttsConfig'
import { PauseIcon, PlayIcon, X } from 'renderer/components/Widgets/SvgIcons'
import { formatGenderAgePart, parseGenderAge } from 'shared/utils'
import { fetchVoicePreviewObjectUrl } from './voicePreview'
import { SettingsMenuItem } from './types'
import {
    defaultVoiceFor,
    genderLabel,
    genderOf,
    getLang,
    languageName,
    sameVoice,
    sortGenders,
    voiceDisplayName,
    withDefault,
    withoutDefault,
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
    const genders = sortGenders(Array.from(new Set(voices.map(genderOf))))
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
                    A default voice is used for {langName} text in any dialect,
                    unless another voice matches the text better. You can choose
                    one default voice for each gender.
                </p>
                {genders.map((gender) => {
                    const current = defaultVoiceFor(
                        userDefaultVoices,
                        lang,
                        gender
                    )
                    const groupName = `default-${lang}-${gender}`
                    const options = voices.filter((v) => genderOf(v) == gender)
                    return (
                        <fieldset key={gender} className="default-voice">
                            <legend>
                                {gender === 'unknown'
                                    ? 'Default voice of unknown gender'
                                    : `Default ${genderLabel(
                                          gender
                                      ).toLowerCase()} voice`}
                            </legend>
                            {options.map((v) => (
                                <label key={keyOf(v)}>
                                    <input
                                        type="radio"
                                        name={groupName}
                                        checked={
                                            !!current && sameVoice(current, v)
                                        }
                                        onChange={() =>
                                            onChangeDefaultVoices(
                                                withDefault(
                                                    userDefaultVoices,
                                                    v
                                                )
                                            )
                                        }
                                    />
                                    {voiceDisplayName(v)} (
                                    {languageName(v.lang)})
                                </label>
                            ))}
                            <label>
                                <input
                                    type="radio"
                                    name={groupName}
                                    checked={!current}
                                    onChange={() =>
                                        onChangeDefaultVoices(
                                            withoutDefault(
                                                userDefaultVoices,
                                                lang,
                                                gender
                                            )
                                        )
                                    }
                                />
                                No default
                            </label>
                        </fieldset>
                    )
                })}
            </section>
        </div>
    )
}

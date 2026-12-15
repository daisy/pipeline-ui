import { TtsVoice } from 'shared/types/ttsConfig'
import { SettingsMenuItem, preferredVoicesSection } from './types'
import {
    defaultVoiceFor,
    genderLabel,
    UNKNOWN_GENDER,
    genderOf,
    getLang,
    languageName,
    preferredLanguages,
    sortGenders,
    voiceDisplayName,
} from './preferredVoiceUtils'

/**
 * Overview of the preferred voices: one row per language, linking to that
 * language's page where its voices and defaults are managed.
 */
export function PreferredVoices({
    userPreferredVoices,
    userDefaultVoices,
    onSelectSection,
}: {
    userPreferredVoices: TtsVoice[]
    userDefaultVoices: TtsVoice[]
    onSelectSection: (section: string) => void
}) {
    const languages = preferredLanguages(userPreferredVoices)
    const browseLink = (
        <button
            type="button"
            className="link"
            onClick={() => onSelectSection(SettingsMenuItem.TTSBrowseVoices)}
        >
            Browse Voices
        </button>
    )
    return (
        <div className="tts-preferred-voices">
            <h2>Preferred voices</h2>
            <p>
                Preferred voices are used before other voices when text is read
                aloud. Add voices from the {browseLink} page, then select a
                language to choose its default voices.
            </p>
            {languages.length == 0 ? (
                <p className="info">There are no preferred voices yet.</p>
            ) : (
                <table className="preferred-languages">
                    <thead>
                        <tr>
                            <th scope="col">Language</th>
                            <th scope="col">Voices</th>
                            <th scope="col">Default voices</th>
                        </tr>
                    </thead>
                    <tbody>
                        {languages.map((lang) => {
                            const voices = userPreferredVoices.filter(
                                (v) => getLang(v.lang) == lang
                            )
                            const defaults = sortGenders(
                                Array.from(
                                    new Set([
                                        'female',
                                        'male',
                                        ...voices.map(genderOf),
                                    ])
                                )
                            )
                                .filter((gender) => gender !== UNKNOWN_GENDER)
                                .map((gender) => ({
                                    gender,
                                    voice: defaultVoiceFor(
                                        userDefaultVoices,
                                        lang,
                                        gender
                                    ),
                                }))
                                .filter((d) => d.voice)
                            return (
                                <tr key={lang}>
                                    <th scope="row">
                                        <button
                                            type="button"
                                            className="link"
                                            onClick={() =>
                                                onSelectSection(
                                                    preferredVoicesSection(lang)
                                                )
                                            }
                                        >
                                            {languageName(lang)}
                                        </button>
                                    </th>
                                    <td>{voices.length}</td>
                                    <td>
                                        {defaults.length == 0
                                            ? 'None'
                                            : defaults
                                                  .map(
                                                      (d) =>
                                                          `${genderLabel(
                                                              d.gender
                                                          )}: ${voiceDisplayName(
                                                              d.voice
                                                          )}`
                                                  )
                                                  .join(', ')}
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            )}
        </div>
    )
}

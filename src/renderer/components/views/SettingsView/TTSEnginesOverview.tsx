import { TTSEngineStatusIcon } from 'renderer/components/Widgets/SvgIcons'
import { useWindowStore } from 'renderer/store'
import { PipelineStatus } from 'shared/types'
import { cloudEngineIds } from 'shared/constants'
import { ttsEngineFallbackNames, ttsEngineSection } from './types'

export function TTSEnginesOverview({
    engineKeys,
    onSelectSection,
}: {
    engineKeys: string[]
    onSelectSection: (section: string) => void
}) {
    const { pipeline, settings } = useWindowStore()
    // local engines the user turned off (see TTSEngineSettings)
    const isOff = (key: string) => {
        const id = 'org.daisy.pipeline.tts.' + key
        return (
            !cloudEngineIds.includes(id) &&
            settings.ttsConfig?.ttsEnginesConnected?.[id] === false
        )
    }
    const engineNotReady = pipeline.status !== PipelineStatus.RUNNING
    const statusLabel = {
        available: 'Available',
        disabled: 'Not connected',
        connecting: 'Connecting...',
        disconnecting: 'Disconnecting...',
        error: 'Error',
    }
    return (
        <div className="tts-engines-overview">
            <h2>Text-to-speech engines</h2>
            <p>
                Select an engine to connect it or change its options. Options
                that apply to all engines are under Options.
            </p>
            {engineNotReady && (
                <p className="startup-status">Starting Pipeline engine...</p>
            )}
            <table>
                <thead>
                    <tr>
                        <th scope="col">Engine</th>
                        <th scope="col">Status</th>
                        <th scope="col">Voices</th>
                    </tr>
                </thead>
                <tbody>
                    {engineKeys.map((key) => {
                        const state = pipeline.ttsEnginesStates?.[key]
                        const status = isOff(key) ? 'disabled' : state?.status
                        const voices =
                            pipeline.ttsVoices?.filter((v) => v.engine == key)
                                .length ?? 0
                        return (
                            <tr key={key}>
                                <th scope="row">
                                    <button
                                        type="button"
                                        className="link"
                                        onClick={() =>
                                            onSelectSection(
                                                ttsEngineSection(key)
                                            )
                                        }
                                    >
                                        {state?.name ??
                                            ttsEngineFallbackNames[key] ??
                                            key}
                                    </button>
                                </th>
                                <td className={`engine-status ${status ?? ''}`}>
                                    <span className="status">
                                        {TTSEngineStatusIcon(status, {
                                            width: 16,
                                            height: 16,
                                        })}
                                        <span>
                                            {isOff(key)
                                                ? 'Turned off'
                                                : (statusLabel[status] ??
                                                  'Unknown')}
                                        </span>
                                    </span>
                                </td>
                                <td>{voices}</td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}

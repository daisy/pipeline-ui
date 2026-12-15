import { useEffect, useState } from 'react'
import { TTSEngineStatusIcon } from 'renderer/components/Widgets/SvgIcons'
import { useWindowStore } from 'renderer/store'
import { propertyScope, setProperties } from 'shared/data/slices/pipeline'
import { EngineProperty, KeyValue, PipelineStatus } from 'shared/types'
// @ts-ignore
import { TTSEngines, cloudEngineIds, enginePropertyKeys } from './TTSEngines'
import { ttsEngineFallbackNames } from './types'
import { EngineScopeNote } from './EngineScopeNote'

const { App } = window

const TTS_PREFIX = 'org.daisy.pipeline.tts.'

// Options with a dedicated widget or label. Any other option the engine
// exposes for this engine is still listed, under "Advanced", so that new
// engine options (e.g. per-engine reserved threads, pipeline-modules#175)
// show up without UI changes.
const knownOptions: {
    [suffix: string]: {
        label: string
        choices?: Array<{ value: string; label: string }>
        type?: 'number'
        min?: number
    }
} = {
    priority: { label: 'Priority', type: 'number', min: 0 },
    threads: { label: 'Reserved threads', type: 'number', min: 0 },
    'threads.reserved': { label: 'Reserved threads', type: 'number', min: 0 },
    samplerate: {
        label: 'Sample rate',
        choices: ['8000', '11025', '16000', '22050', '44100', '48000'].map(
            (v) => ({ value: v, label: `${v} Hz` })
        ),
    },
}

const humanize = (suffix: string) =>
    suffix.charAt(0).toUpperCase() + suffix.slice(1).replace(/[.-]/g, ' ')

export function TTSEngineSettings({
    engineKey,
    ttsEngineProperties,
    ttsEnginesConnected,
    disabled = false,
    onChangeTtsEngineProperties,
    onChangeTtsEngineConnected,
}: {
    engineKey: string // short engine key, e.g. 'google'
    ttsEngineProperties: Array<KeyValue>
    ttsEnginesConnected: Object
    disabled?: boolean
    onChangeTtsEngineProperties: (props: Array<KeyValue>) => void
    onChangeTtsEngineConnected: (
        engineId: string,
        isConnected: boolean,
        props: Array<KeyValue>
    ) => void
}) {
    const { pipeline, settings } = useWindowStore()
    // Some options (e.g. reserved threads) can only be set by an admin
    const canEdit = (name: string) =>
        !disabled &&
        propertyScope(settings.engineMode, pipeline.clientCapability, name) !==
            null
    const engineId = TTS_PREFIX + engineKey
    const engineState = pipeline.ttsEnginesStates?.[engineKey]
    const engineName =
        engineState?.name ?? ttsEngineFallbackNames[engineKey] ?? engineKey
    const isCloud = cloudEngineIds.includes(engineId)
    const engineNotReady = pipeline.status !== PipelineStatus.RUNNING
    const voiceCount =
        pipeline.ttsVoices?.filter((v) => v.engine == engineKey).length ?? 0
    const supportsSpeechRate = engineState?.features?.includes('speech-rate')

    // Local engines turn on by themselves when found (e.g. eSpeak from
    // Homebrew): let the user turn one off. Saved as not connected, so the
    // app sends enabled=false again whenever the engine starts.
    const enabledName = engineId + '.enabled'
    const savedConnected = (ttsEnginesConnected as Record<string, boolean>)?.[
        engineId
    ]
    const engineOn =
        savedConnected ?? pipeline.properties?.[enabledName]?.value !== 'false'
    const canToggle = canEdit(enabledName) && !engineNotReady
    const adminOnly = !disabled && !canEdit(enabledName)
    const engineOff = !isCloud && !engineOn
    const toggleEngine = (on: boolean) => {
        if (!canToggle) return
        App.store.dispatch(
            setProperties({
                values: [{ name: enabledName, value: on ? 'true' : 'false' }],
                sendToAPI: true,
            })
        )
        onChangeTtsEngineConnected(engineId, on, ttsEngineProperties)
    }

    // Engine options, as exposed by the engine (admin properties)
    const options: EngineProperty[] = Object.values(
        (pipeline.properties ?? {}) as { [key: string]: EngineProperty }
    )
        .filter(
            (p) =>
                p.name.startsWith(engineId + '.') &&
                !p.name.endsWith('.enabled') &&
                !enginePropertyKeys.includes(p.name)
        )
        .sort((a, b) => a.name.localeCompare(b.name))
    const suffixOf = (p: EngineProperty) => p.name.slice(engineId.length + 1)
    const mainOptions = options.filter((p) => knownOptions[suffixOf(p)])
    const advancedOptions = options.filter((p) => !knownOptions[suffixOf(p)])

    // Values being edited, committed on blur / enter / select
    const savedValue = (name: string) =>
        ttsEngineProperties.find((p) => p.key == name)?.value ??
        pipeline.properties?.[name]?.value ??
        ''
    const [draft, setDraft] = useState<{ [name: string]: string }>({})
    useEffect(() => setDraft({}), [engineKey])

    const commit = (name: string, value: string) => {
        if (!canEdit(name)) return
        value = value.trim()
        setDraft(({ [name]: _, ...rest }) => rest)
        if (value == savedValue(name)) return
        App.store.dispatch(
            setProperties({ values: [{ name, value }], sendToAPI: true })
        )
        onChangeTtsEngineProperties([
            ...ttsEngineProperties.filter((p) => p.key != name),
            { key: name, value },
        ])
    }

    const renderOption = (p: EngineProperty) => {
        const suffix = suffixOf(p)
        const known = knownOptions[suffix]
        const id = `tts-option-${p.name}`
        const value = draft[p.name] ?? savedValue(p.name)
        const editable = canEdit(p.name)
        const descId =
            p.desc || !editable ? `${id}-desc` : undefined
        return (
            <div className="field" key={p.name}>
                <label htmlFor={id}>{known?.label ?? humanize(suffix)}</label>
                {known?.choices ? (
                    <select
                        id={id}
                        disabled={!editable}
                        aria-describedby={descId}
                        value={value}
                        onChange={(e) => commit(p.name, e.target.value)}
                    >
                        {!known.choices.some((c) => c.value == value) && (
                            <option value={value}>{value || 'Default'}</option>
                        )}
                        {known.choices.map((c) => (
                            <option key={c.value} value={c.value}>
                                {c.label}
                            </option>
                        ))}
                    </select>
                ) : (
                    <input
                        id={id}
                        type={known?.type ?? 'text'}
                        min={known?.min}
                        disabled={!editable}
                        aria-describedby={descId}
                        value={value}
                        onChange={(e) =>
                            setDraft((d) => ({
                                ...d,
                                [p.name]: e.target.value,
                            }))
                        }
                        onBlur={(e) => commit(p.name, e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter')
                                commit(p.name, (e.target as any).value)
                        }}
                    />
                )}
                {(p.desc || !editable) && (
                    <p id={descId} className="info">
                        {p.desc}
                        {!editable &&
                            !disabled &&
                            `${p.desc ? ' ' : ''}Only the engine's administrator can change this.`}
                    </p>
                )}
            </div>
        )
    }

    const statusLabel = {
        available: 'Available',
        disabled: 'Not available',
        connecting: 'Connecting...',
        disconnecting: 'Disconnecting...',
        error: 'Error',
    }

    return (
        <div className="tts-engine-settings">
            <h2>{engineName}</h2>
            <EngineScopeNote />
            {!isCloud && (
                <>
                    <div className="field">
                        <label htmlFor="tts-engine-on">Use {engineName}</label>
                        <input
                            type="checkbox"
                            id="tts-engine-on"
                            checked={engineOn}
                            disabled={!canToggle}
                            onChange={(e) => toggleEngine(e.target.checked)}
                            aria-describedby={
                                adminOnly ? 'tts-engine-on-info' : undefined
                            }
                        />
                    </div>
                    {adminOnly && (
                        <p className="info" id="tts-engine-on-info">
                            Only the engine administrator can change this.
                        </p>
                    )}
                </>
            )}

            {/* the rest is grayed out while a local engine is turned off */}
            <fieldset className="engine-settings-body" disabled={engineOff}>
                <section aria-labelledby="tts-engine-status">
                    <h3 id="tts-engine-status">
                        {isCloud ? 'Connection' : 'Status'}
                    </h3>
                    {isCloud ? (
                        <div className="tts-engines">
                            <TTSEngines
                                key={engineId}
                                onlyEngine={engineId}
                                ttsEngineProperties={ttsEngineProperties}
                                ttsEnginesConnected={ttsEnginesConnected}
                                disabled={disabled}
                                onChangeTtsEngineProperties={
                                    onChangeTtsEngineProperties
                                }
                                onChangeTtsEngineConnected={
                                    onChangeTtsEngineConnected
                                }
                            />
                        </div>
                    ) : engineNotReady ? (
                        <p>Starting Pipeline engine...</p>
                    ) : (
                        <>
                            <div
                                className={`engine-status ${
                                    engineOff
                                        ? 'disabled'
                                        : (engineState?.status ?? '')
                                }`}
                            >
                                {TTSEngineStatusIcon(
                                    engineOff
                                        ? 'disabled'
                                        : engineState?.status,
                                    { width: 20, height: 20 }
                                )}
                                <span>
                                    {engineOff
                                        ? 'Turned off'
                                        : (statusLabel[engineState?.status] ??
                                          'Unknown')}
                                </span>
                            </div>
                            {!engineOff &&
                                engineState?.message &&
                                engineState.status != 'available' && (
                                    <details>
                                        <summary>Details</summary>
                                        <pre>{engineState.message}</pre>
                                    </details>
                                )}
                            <p className="info">
                                This engine runs on this computer and needs no
                                account or credentials.
                            </p>
                        </>
                    )}
                    <p className="info">
                        {voiceCount > 0
                            ? `${voiceCount} voice${
                                  voiceCount == 1 ? '' : 's'
                              } available.`
                            : 'No voices available from this engine.'}{' '}
                        {supportsSpeechRate &&
                            'Supports the speech rate set under Options.'}
                    </p>
                </section>

                <section aria-labelledby="tts-engine-options">
                    <h3 id="tts-engine-options">Options</h3>
                    {disabled ? (
                        <p className="info">
                            This engine doesn't let the app change its options.
                            Ask the engine's administrator.
                        </p>
                    ) : options.length == 0 ? (
                        <p className="info">
                            {engineNotReady
                                ? 'Options will be available once the engine has started.'
                                : 'This engine has no specific options.'}
                        </p>
                    ) : (
                        <>
                            {mainOptions.map(renderOption)}
                            {advancedOptions.length > 0 && (
                                <details className="advanced-tts-options">
                                    <summary>Advanced</summary>
                                    <div className="advanced-tts-fields">
                                        {advancedOptions.map(renderOption)}
                                    </div>
                                </details>
                            )}
                        </>
                    )}
                </section>
            </fieldset>
        </div>
    )
}

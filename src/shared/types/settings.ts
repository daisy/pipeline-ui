import { NameValue, PipelineInstanceProperties, Webservice } from './pipeline'
import { _TtsConfig_v150, TtsConfig, TtsVoice } from './ttsConfig'

export enum ColorScheme {
    system = 'System default mode',
    light = 'Light mode',
    dark = 'Dark mode',
}
export enum Font {
    system = 'System (default)',
    arial = 'Arial',
    couriernew = 'Courier New',
    georgia = 'Georgia',
    luciole = 'Luciole',
    monospace = 'Monospace',
    timesnewroman = 'Times New Roman',
    verdana = 'Verdana',
}

export const TextSizeOptions = [
    70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 210, 220,
    230, 240, 250,
]

export const DefaultTextSize = 100
export const DefaultVoiceTableThreshold = 25

export enum ClosingMainWindowAction {
    keepall = 'Keep all jobs opened with the application running in tray',
    keepengine = 'Close all jobs but keep the application running in tray',
    close = 'Quit the application',
    ask = 'Ask the preferred action on closing the window',
}
export type KeyValue = {
    key: string
    value: string
}

export type ScriptFrequency = {
    scriptId: string
    count: number
}

export type ScriptOptionOverrides = {
    scriptId: string
    optionOverrides: Array<NameValue>
}

export type EngineConnectionMode = 'embedded' | 'external'

/** Anonymous usage data sent to DAISY (#346), opt-in */
export type UsageInsightsSettings = {
    // undefined until the user answers; false is final unless changed in Settings
    consent?: boolean
    // the app version the first_launch event was last sent for
    lastVersion?: string
    // the app version the consent question was last asked in
    askedVersion?: string
}

export type ExternalEngineConfig = {
    webservice: Webservice
    authId?: string
    secret?: string
}

// Idea of evolutions :
// allow connection to multiple pipelines at the same time with an array of pipeline properties
// This could allow the calling of scripts from pipeline with different features enabled, like specific TTS systems (acapela or SAPI)

// added in settings version 1.10.0:
// engineMode/externalEngine configure whether the app uses the embedded engine or connects to an external web service
export type ApplicationSettings = {
    settingsVersion: '1.10.0'
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Pipeline instance properties for IPCs
    pipelineInstanceProps?: PipelineInstanceProperties
    engineMode: EngineConnectionMode
    externalEngine?: ExternalEngineConfig
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    confirmOnCloseFinishedJob?: boolean
    contextMenuValidationChecksAccessibility?: boolean
    ttsConfig?: TtsConfig
    autoCheckUpdate?: boolean
    textSize?: number
    fontName?: string
    sponsorshipMessageLastShown?: number
    aiEngineProperties?: Array<KeyValue>
    scriptFrequency?: Array<ScriptFrequency>
    sortScriptsByFrequency: boolean
    suggestOptionValues: boolean
    lastUsedScriptOptionOverrides: Array<ScriptOptionOverrides>
    voiceTableThreshold: number
    logLevel?: 'error' | 'warn' | 'info' | 'verbose' | 'debug' | 'silly'
    usageInsights?: UsageInsightsSettings
}

export function migrateSettings(
    settings:
        | ApplicationSettings
        | _ApplicationSettings_v190
        | _ApplicationSettings_v180
        | _ApplicationSettings_v170
        | _ApplicationSettings_v160
        | _ApplicationSettings_v150
        | _ApplicationSettings_v140
        | _ApplicationSettings_v130
        | _ApplicationSettings_v0
): ApplicationSettings {
    // Take the content of the settings file
    // And apply migration process in order based on current settings version
    const migratorsKeys = Array.from(migrators.keys()).reverse()
    const lastMigrator = migratorsKeys.indexOf(settings['settingsVersion'])
    let newSettings = Object.assign({}, settings)
    for (const migratorVersionToApply of migratorsKeys.filter(
        (m, i) => i > lastMigrator
    )) {
        console.log('Migrating settings to version', migratorVersionToApply)
        newSettings = migrators.get(migratorVersionToApply)(newSettings)
    }
    return newSettings as ApplicationSettings
}

/**
 * Settings incremental migrators :
 * A migrator take the last-release setting type and update it to the newest
 * The migrator key should be the version targeted by the change
 * (For example, if we are updating settings for app version 1.0.0,
 * we should add a migrator with key '1.0.0' at the begining of the map)
 *
 * Always add the latest migrator at the begining of the map
 * (migrate use the first key as last iterator to apply )
 */
const migrators: Map<string, (prev: any) => any> = new Map<
    string,
    (prev: any) => any
>([
    // Insert new migrators here as [ 'version', (prev) => ApplicationSettings ]
    // Don't forget to update the settings class of previous migrators
    [
        '1.10.0',
        (prev: _ApplicationSettings_v190): ApplicationSettings => {
            const { settingsVersion, ...toKeep } = prev
            return {
                settingsVersion: '1.10.0',
                engineMode: 'embedded',
                ...toKeep,
            } as ApplicationSettings
        },
    ],
    [
        '1.9.0',
        (prev: _ApplicationSettings_v180): _ApplicationSettings_v190 => {
            const { settingsVersion, ...toKeep } = prev
            return {
                settingsVersion: '1.9.0',
                voiceTableThreshold: DefaultVoiceTableThreshold,
                ...toKeep,
            } as _ApplicationSettings_v190
        },
    ],
    [
        '1.8.0',
        (prev: _ApplicationSettings_v170): _ApplicationSettings_v180 => {
            const { settingsVersion, ...toKeep } = prev
            return {
                settingsVersion: '1.8.0',
                ...toKeep,
                ttsConfig: prev.ttsConfig
                    ? {
                          ...prev.ttsConfig,
                          preferredVoices: prev.ttsConfig.preferredVoices.map(
                              ({ engine, name, lang, gender }) => ({
                                  engine,
                                  name,
                                  lang,
                                  gender,
                              })
                          ),
                          defaultVoices: prev.ttsConfig.defaultVoices.map(
                              ({ engine, name, lang, gender }) => ({
                                  engine,
                                  name,
                                  lang,
                                  gender,
                              })
                          ),
                      }
                    : prev.ttsConfig,
            } as _ApplicationSettings_v180
        },
    ],
    [
        '1.7.0',
        (prev: _ApplicationSettings_v160): _ApplicationSettings_v170 => {
            const { settingsVersion, ...toKeep } = prev
            return {
                settingsVersion: '1.7.0',
                ttsConfig: {
                    ...prev.ttsConfig,
                    ttsEnginesConnected: {},
                },
                textSize: DefaultTextSize,
                fontName: 'system',
                sortScriptsByFrequency: true,
                scriptFrequency: [],
                suggestOptionValues: true,
                aiEngineProperties: [],
                lastUsedScriptOptionOverrides: [],
                ...toKeep,
            } as _ApplicationSettings_v170
        },
    ],
    [
        '1.6.0',
        (prev: _ApplicationSettings_v150): _ApplicationSettings_v160 => {
            const { settingsVersion, ...toKeep } = prev
            return {
                settingsVersion: '1.6.0',
                ttsConfig: {
                    ...prev.ttsConfig,
                    ttsEnginesConnected: {},
                },
                textSize: DefaultTextSize,
                fontName: 'system',
                ...toKeep,
            } as _ApplicationSettings_v160
        },
    ],
    [
        '1.5.0',
        (prev: _ApplicationSettings_v140): _ApplicationSettings_v150 => {
            const { settingsVersion, ...toKeep } = prev
            return {
                settingsVersion: '1.5.0',
                sponsorshipMessageLastShown: 0,
                ...toKeep,
            } as _ApplicationSettings_v150
        },
    ],
    [
        '1.4.0',
        (prev: _ApplicationSettings_v130): _ApplicationSettings_v140 => {
            const {
                // Removed, changed or renamed :
                settingsVersion,
                ttsConfig,
                // remaining unchanged settings
                ...toKeep
            } = prev
            // changes in pipeline properties

            return {
                settingsVersion: '1.4.0',
                ttsConfig: {
                    ...prev.ttsConfig,
                    defaultVoices: [], // new default voices setting
                },
                ...toKeep,
            } as _ApplicationSettings_v140
        },
    ],
    [
        '1.3.0',
        (prev: _ApplicationSettings_v0): _ApplicationSettings_v130 => {
            const {
                // Removed, changed or renamed :
                runLocalPipeline,
                localPipelineProps,
                useRemotePipeline,
                remotePipelineWebservice,
                appStateOnClosingMainWindow,
                jobsStateOnClosingMainWindow,
                // remaining unchanged settings
                ...toKeep
            } = prev
            // changes in pipeline properties

            let localPipelineHome = undefined
            let prevPipelinePros = {}
            if (localPipelineProps) {
                let { localPipelineHome: temp, ..._prev } = localPipelineProps
                localPipelineHome = temp
                prevPipelinePros = _prev
            }

            return {
                settingsVersion: '1.3.0',
                downloadFolder: prev.downloadFolder,
                pipelineInstanceProps: {
                    pipelineType: 'embedded',
                    pipelineHome: localPipelineHome,
                    ...prevPipelinePros,
                },
                onClosingMainWindow:
                    appStateOnClosingMainWindow == undefined
                        ? undefined
                        : appStateOnClosingMainWindow == 'ask'
                          ? 'ask'
                          : appStateOnClosingMainWindow == 'close'
                            ? 'close'
                            : jobsStateOnClosingMainWindow == 'close'
                              ? 'keepengine'
                              : 'keepall',
                ...toKeep,
            } as _ApplicationSettings_v130
        },
    ],
])

// added in settings version 1.9.0:
// voiceTableThreshold controls when Browse Voices auto-renders matching results
export type _ApplicationSettings_v190 = {
    settingsVersion: '1.9.0'
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Pipeline instance properties for IPCs
    pipelineInstanceProps?: PipelineInstanceProperties
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    confirmOnCloseFinishedJob?: boolean
    contextMenuValidationChecksAccessibility?: boolean
    ttsConfig?: TtsConfig
    autoCheckUpdate?: boolean
    textSize?: number
    fontName?: string
    sponsorshipMessageLastShown?: number
    aiEngineProperties?: Array<KeyValue>
    scriptFrequency?: Array<ScriptFrequency>
    sortScriptsByFrequency: boolean
    suggestOptionValues: boolean
    lastUsedScriptOptionOverrides: Array<ScriptOptionOverrides>
    voiceTableThreshold: number
    logLevel?: 'error' | 'warn' | 'info' | 'verbose' | 'debug' | 'silly'
}

// added in settings version 1.8.0:
// removed id, href from stored TtsVoice; preview stripped on save and looked up live
export type _ApplicationSettings_v180 = {
    settingsVersion: '1.8.0'
    downloadFolder?: string
    pipelineInstanceProps?: PipelineInstanceProperties
    colorScheme: keyof typeof ColorScheme
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    confirmOnCloseFinishedJob?: boolean
    ttsConfig?: TtsConfig
    autoCheckUpdate?: boolean
    textSize?: number
    fontName?: string
    sponsorshipMessageLastShown?: number
    aiEngineProperties?: Array<KeyValue>
    scriptFrequency?: Array<ScriptFrequency>
    sortScriptsByFrequency: boolean
    suggestOptionValues: boolean
    lastUsedScriptOptionOverrides: Array<ScriptOptionOverrides>
    logLevel?: 'error' | 'warn' | 'info' | 'verbose' | 'debug' | 'silly'
}
// added in settings version 1.7.0:
// scriptFrequency, aiEngineProperties, sortScriptsByFrequency, suggestOptionValues
export type _ApplicationSettings_v170 = {
    settingsVersion: '1.7.0'
    downloadFolder?: string
    pipelineInstanceProps?: PipelineInstanceProperties
    colorScheme: keyof typeof ColorScheme
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    ttsConfig?: TtsConfig
    autoCheckUpdate?: boolean
    textSize?: number
    fontName?: string
    sponsorshipMessageLastShown?: number
    aiEngineProperties?: Array<KeyValue>
    scriptFrequency?: Array<ScriptFrequency>
    sortScriptsByFrequency: boolean
    suggestOptionValues: boolean
    lastUsedScriptOptionOverrides: Array<ScriptOptionOverrides>
}

// added in settings version 1.6.0: TtsConfig has ttsEnginesConnected
export type _ApplicationSettings_v160 = {
    settingsVersion: '1.6.0'
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Pipeline instance properties for IPCs
    pipelineInstanceProps?: PipelineInstanceProperties
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    ttsConfig?: TtsConfig
    autoCheckUpdate?: boolean
    textSize?: number
    fontName?: string
    sponsorshipMessageLastShown?: number
}

export type _ApplicationSettings_v150 = {
    settingsVersion: '1.5.0'
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Pipeline instance properties for IPCs
    pipelineInstanceProps?: PipelineInstanceProperties
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    // tts preferred voices
    ttsConfig?: _TtsConfig_v150
    autoCheckUpdate?: boolean
    sponsorshipMessageLastShown?: number
}

export type _ApplicationSettings_v140 = {
    settingsVersion: '1.4.0'
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Pipeline instance properties for IPCs
    pipelineInstanceProps?: PipelineInstanceProperties
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    // tts preferred voices
    ttsConfig?: {
        preferredVoices: Array<TtsVoice>
        ttsEngineProperties: Array<KeyValue>
        xmlFilepath?: string
        defaultVoices: Array<TtsVoice>
    }
    autoCheckUpdate?: boolean
}
export type _ApplicationSettings_v130 = {
    settingsVersion: '1.3.0'
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Pipeline instance properties for IPCs
    pipelineInstanceProps?: PipelineInstanceProperties
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    onClosingMainWindow?: keyof typeof ClosingMainWindowAction
    editJobOnNewTab?: boolean
    // tts preferred voices
    ttsConfig?: {
        preferredVoices: Array<TtsVoice>
        ttsEngineProperties: Array<KeyValue>
        xmlFilepath?: string
    }
    autoCheckUpdate?: boolean
}

/////// Keeping previous applications settings here for history and for migrators
/**
 * Initial version of settings
 */
type _ApplicationSettings_v0 = {
    // Default folder to download the results on the user disk
    downloadFolder?: string
    // Local pipeline server
    // - Run or not a local pipeline server
    runLocalPipeline?: boolean
    // - Local pipeline settings
    localPipelineProps?: {
        /**
         * optional path of the local installation of the pipeline,
         *
         * defaults to the application resources/daisy-pipeline
         */
        localPipelineHome?: string
        appDataFolder?: string
        logsFolder?: string
        /**
         * optional path to the java runtime
         *
         * defaults to the application resource/jre folder
         */
        jrePath?: string
        /**
         * Webservice configuration to use for embedded pipeline,
         *
         * defaults to a localhost managed configuration :
         * ```js
         * {
         *      host: "localhost"
         *      port: 0, // will search for an available port on the current host when calling launch() the first time
         *      path: "/ws"
         * }
         * ```
         *
         */
        webservice?: Webservice
        /**
         *
         */
        onError?: (error: string) => void
        onMessage?: (message: string) => void
    }
    // Remote pipeline settings
    // - Use a remote pipeline instead of the local one
    useRemotePipeline?: boolean
    // - Remote pipeline connection settings
    remotePipelineWebservice?: Webservice
    // Dark mode selector
    colorScheme: keyof typeof ColorScheme
    // Actions to perform when closing the main window
    appStateOnClosingMainWindow?: 'keep' | 'close' | 'ask'
    jobsStateOnClosingMainWindow?: 'keep' | 'close'
    // tts preferred voices
    ttsConfig?: {
        preferredVoices: Array<TtsVoice>
        ttsEngineProperties: Array<KeyValue>
        xmlFilepath?: string
    }
    autoCheckUpdate?: boolean
}

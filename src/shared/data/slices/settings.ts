import { createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import {
    ApplicationSettings,
    ClosingMainWindowAction,
    ColorScheme,
    EngineConnectionMode,
    ExternalEngineConfig,
    Font,
    KeyValue,
    PipelineInstanceProperties,
    ScriptFrequency,
    ScriptOptionOverrides,
    TtsConfig,
    UsageInsightsSettings,
} from 'shared/types'
import { RootState } from 'shared/types/store'

const buildEngineMode = (
    engineMode: EngineConnectionMode | undefined
): EngineConnectionMode =>
    BUILD_ENABLE_EXTERNAL_ENGINE && engineMode === 'external'
        ? 'external'
        : 'embedded'

const buildExternalEngineConfig = (
    externalEngine: ExternalEngineConfig | undefined
) => (BUILD_ENABLE_EXTERNAL_ENGINE ? externalEngine : undefined)

export const settings = createSlice({
    name: 'settings',
    initialState: {
        // Default settings requires some nodejs only methods
        // initialization and real default state is in the middleware readSettings()
        downloadFolder: undefined,
        // Local pipeline properties
        pipelineInstanceProps: {
            pipelineType: 'embedded',
            webservice: {
                // Note : localhost resolve as ipv6 ':::' in nodejs, but we need ipv4 for the pipeline
                host: '127.0.0.1',
                port: 0,
                path: '/ws',
                lastStart: 0,
            },
        } as PipelineInstanceProperties,
        engineMode: 'embedded',
        colorScheme: 'system',
        onClosingMainWindow: undefined, // Undeterminate to display the app-opening dialog
        editJobOnNewTab: true,
        ttsConfig: undefined,
        autoCheckUpdate: true,
        sponsorshipMessageLastShown: 0,
    } as ApplicationSettings,
    reducers: {
        // general state changer, not recommended based on how redux works
        setSettings: (
            state: ApplicationSettings,
            action: PayloadAction<ApplicationSettings>
        ) => {
            if (action.payload.downloadFolder)
                state.downloadFolder = action.payload.downloadFolder
            if (action.payload.pipelineInstanceProps)
                state.pipelineInstanceProps =
                    action.payload.pipelineInstanceProps
            if (action.payload.engineMode) {
                state.engineMode = buildEngineMode(action.payload.engineMode)
            } else if (!BUILD_ENABLE_EXTERNAL_ENGINE) {
                state.engineMode = 'embedded'
            }
            state.externalEngine = buildExternalEngineConfig(
                action.payload.externalEngine
            )
            if (action.payload.colorScheme)
                state.colorScheme = action.payload.colorScheme
            if (action.payload.onClosingMainWindow)
                state.onClosingMainWindow = action.payload.onClosingMainWindow
            if (action.payload.editJobOnNewTab)
                state.editJobOnNewTab = action.payload.editJobOnNewTab
            if (action.payload.ttsConfig)
                state.ttsConfig = action.payload.ttsConfig
            if (action.payload.autoCheckUpdate !== undefined) {
                state.autoCheckUpdate = action.payload.autoCheckUpdate
            }
            if (action.payload.voiceTableThreshold !== undefined) {
                state.voiceTableThreshold = action.payload.voiceTableThreshold
            }
            if (
                action.payload.contextMenuValidationChecksAccessibility !==
                undefined
            ) {
                state.contextMenuValidationChecksAccessibility =
                    action.payload.contextMenuValidationChecksAccessibility
            }
        },
        save: (state: ApplicationSettings) => {
            // save action to trigger middleware save on disk
        },
        setDownloadPath: (
            state: ApplicationSettings,
            action: PayloadAction<string>
        ) => {
            state.downloadFolder = action.payload
        },
        setAutoCheckUpdate: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.autoCheckUpdate = action.payload
        },
        setPipelineProperties: (
            state: ApplicationSettings,
            action: PayloadAction<PipelineInstanceProperties>
        ) => {
            state.pipelineInstanceProps = action.payload
        },
        setEngineMode: (
            state: ApplicationSettings,
            action: PayloadAction<EngineConnectionMode>
        ) => {
            state.engineMode = buildEngineMode(action.payload)
        },
        setExternalEngineConfig: (
            state: ApplicationSettings,
            action: PayloadAction<ExternalEngineConfig | undefined>
        ) => {
            state.externalEngine = buildExternalEngineConfig(action.payload)
        },
        setColorScheme: (
            state: ApplicationSettings,
            action: PayloadAction<keyof typeof ColorScheme>
        ) => {
            state.colorScheme = action.payload
        },
        setClosingMainWindowAction: (
            state: ApplicationSettings,
            action: PayloadAction<keyof typeof ClosingMainWindowAction>
        ) => {
            state.onClosingMainWindow = action.payload
        },
        setEditJobOnNewTab: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.editJobOnNewTab = action.payload
        },
        setConfirmOnCloseFinishedJob: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.confirmOnCloseFinishedJob = action.payload
        },
        setContextMenuValidationChecksAccessibility: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.contextMenuValidationChecksAccessibility = action.payload
        },
        setTtsConfig: (
            state: ApplicationSettings,
            action: PayloadAction<TtsConfig>
        ) => {
            state.ttsConfig = action.payload
        },
        setSponsorshipMessageLastShown: (
            state: ApplicationSettings,
            action: PayloadAction<number>
        ) => {
            state.sponsorshipMessageLastShown = action.payload
        },
        setFont: (
            state: ApplicationSettings,
            action: PayloadAction<keyof typeof Font>
        ) => {
            state.fontName = action.payload
        },
        setTextSize: (
            state: ApplicationSettings,
            action: PayloadAction<number>
        ) => {
            state.textSize = action.payload
        },
        setScriptFrequency: (
            state: ApplicationSettings,
            action: PayloadAction<Array<ScriptFrequency>>
        ) => {
            state.scriptFrequency = action.payload
        },
        setAiEngineProperties: (
            state: ApplicationSettings,
            action: PayloadAction<Array<KeyValue>>
        ) => {
            state.aiEngineProperties = action.payload
        },
        setSortScriptsByFrequency: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.sortScriptsByFrequency = action.payload
        },
        setSuggestOptionValues: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.suggestOptionValues = action.payload
        },
        setLastUsedScriptOptionOverrides: (
            state: ApplicationSettings,
            action: PayloadAction<Array<ScriptOptionOverrides>>
        ) => {
            state.lastUsedScriptOptionOverrides = action.payload
        },
        setVoiceTableThreshold: (
            state: ApplicationSettings,
            action: PayloadAction<number>
        ) => {
            state.voiceTableThreshold = action.payload
        },
        setUsageInsightsConsent: (
            state: ApplicationSettings,
            action: PayloadAction<boolean>
        ) => {
            state.usageInsights = {
                ...state.usageInsights,
                consent: action.payload,
            }
        },
        setUsageInsightsAskedVersion: (
            state: ApplicationSettings,
            action: PayloadAction<string>
        ) => {
            state.usageInsights = {
                ...state.usageInsights,
                askedVersion: action.payload,
            }
        },
        setUsageInsightsLastVersion: (
            state: ApplicationSettings,
            action: PayloadAction<string>
        ) => {
            state.usageInsights = {
                ...state.usageInsights,
                lastVersion: action.payload,
            }
        },
    },
})

export const {
    save,
    setDownloadPath,
    setSettings,
    setPipelineProperties,
    setEngineMode,
    setExternalEngineConfig,
    setColorScheme,
    setClosingMainWindowAction,
    setTtsConfig,
    setAutoCheckUpdate,
    setEditJobOnNewTab,
    setConfirmOnCloseFinishedJob,
    setContextMenuValidationChecksAccessibility,
    setSponsorshipMessageLastShown,
    setFont,
    setTextSize,
    setScriptFrequency,
    setAiEngineProperties,
    setSortScriptsByFrequency,
    setSuggestOptionValues,
    setLastUsedScriptOptionOverrides,
    setVoiceTableThreshold,
    setUsageInsightsConsent,
    setUsageInsightsLastVersion,
    setUsageInsightsAskedVersion,
} = settings.actions

export const selectors = {
    selectSettings: (s: RootState) => s.settings,
    selectDownloadPath: (state: RootState) => state.settings.downloadFolder,
    selectPipelineProperties: (s: RootState) =>
        s.settings.pipelineInstanceProps,
    selectEngineMode: (s: RootState) => buildEngineMode(s.settings.engineMode),
    selectExternalEngine: (s: RootState) =>
        buildExternalEngineConfig(s.settings.externalEngine),
    selectColorScheme: (s: RootState) => s.settings.colorScheme,
    selectClosingAction: (s: RootState) => s.settings.onClosingMainWindow,
    selectEditOnNewTab: (s: RootState) => s.settings.editJobOnNewTab,
    selectConfirmOnCloseFinishedJob: (s: RootState) =>
        s.settings.confirmOnCloseFinishedJob,
    selectContextMenuValidationChecksAccessibility: (s: RootState) =>
        s.settings.contextMenuValidationChecksAccessibility,
    selectTtsConfig: (s: RootState) => s.settings.ttsConfig,
    selectAutoCheckUpdate: (s: RootState) => s.settings.autoCheckUpdate,

    selectScriptFrequency: (s: RootState) => s.settings.scriptFrequency,
    selectAiEngineProperties: (s: RootState) => s.settings.aiEngineProperties,
    selectSortScriptsByFrequency: (s: RootState) =>
        s.settings.sortScriptsByFrequency,
    selectSuggestOptionValues: (s: RootState) => s.settings.suggestOptionValues,
    selectLastUsedScriptOptionOverrides: (s: RootState) =>
        s.settings.lastUsedScriptOptionOverrides,
    selectVoiceTableThreshold: (s: RootState) => s.settings.voiceTableThreshold,
    selectUsageInsights: (s: RootState): UsageInsightsSettings =>
        s.settings.usageInsights ?? {},
}
// prettier-ignore
export const {
    selectSettings,
    selectDownloadPath,
    selectPipelineProperties,
    selectEngineMode,
    selectExternalEngine,
    selectColorScheme,
    selectClosingAction,
    selectTtsConfig,
    selectAutoCheckUpdate,
    selectEditOnNewTab,
    selectScriptFrequency,
    selectAiEngineProperties,
    selectSortScriptsByFrequency,
    selectSuggestOptionValues,
    selectLastUsedScriptOptionOverrides,
    selectVoiceTableThreshold,
    selectConfirmOnCloseFinishedJob,
    selectContextMenuValidationChecksAccessibility,
    selectUsageInsights,
} = selectors

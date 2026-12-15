import { KeyValue } from './settings'

export type TtsVoice = {
    engine: string
    name: string
    lang: string
    gender: string
    priority?: number
    preview?: string
    // only in settings saved by 1.13 snapshots: a default voice for one
    // dialect. These are ignored, see ttsVoiceSelection.ts.
    dialect?: string
}

export type TtsConfig = {
    preferredVoices: Array<TtsVoice>
    defaultVoices: Array<TtsVoice>
    ttsEngineProperties: Array<KeyValue>
    xmlFilepath?: string
    ttsEnginesConnected: Object
}
export type _TtsConfig_v150 = {
    preferredVoices: Array<TtsVoice>
    defaultVoices: Array<TtsVoice>
    ttsEngineProperties: Array<KeyValue>
    xmlFilepath?: string
}

export type TtsEngineState = {
    status?: 'disabled' | 'connecting' | 'available' | 'disconnecting' | 'error'
    features?: Array<string>
    message?: string
    name?: string
    voicesUrl?: string
}

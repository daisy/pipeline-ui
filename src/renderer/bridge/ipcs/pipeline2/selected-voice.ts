import { ipcRenderer } from 'electron'
import { IPC } from 'shared/constants'
import { TtsVoice } from 'shared/types/ttsConfig'

export function fetchSelectedVoice(
    query: { lang: string; gender: string },
    voices: { preferredVoices: TtsVoice[]; defaultVoices: TtsVoice[] }
): Promise<TtsVoice | null> {
    return ipcRenderer.invoke(IPC.PIPELINE.SELECTED_VOICE, query, voices)
}

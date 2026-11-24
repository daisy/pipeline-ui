import { info } from 'electron-log'

export async function fetchVoicePreviewObjectUrl(previewUrl: string) {
    const preview = await window.App.fetchVoicePreview(previewUrl)
    if (!preview?.ok || !preview.audio) {
        console.error(
            'fetchVoicePreviewObjectUrl: preview fetch failed',
            previewUrl,
            !preview?.ok ? preview?.error : 'empty audio buffer'
        )
        return null
    }

    const blob = new Blob([preview.audio], {
        type: preview.contentType ?? 'audio/wav',
    })
    return URL.createObjectURL(blob)
}

// Diagnostics for slow previews: log the audio's length and how much
// silence it starts with. Uses an offline context, so it does not open the
// audio device.
export async function logVoicePreviewAudioInfo(
    label: string,
    objectUrl: string
) {
    try {
        const data = await (await fetch(objectUrl)).arrayBuffer()
        const buffer = await new OfflineAudioContext(
            1,
            1,
            44100
        ).decodeAudioData(data)
        const samples = buffer.getChannelData(0)
        let first = samples.findIndex((s) => Math.abs(s) > 0.01)
        if (first < 0) first = samples.length
        info(
            `VOICE_PREVIEW_TIMING: ${label} audio`,
            `duration: ${Math.round(buffer.duration * 1000)}ms`,
            `leading silence: ${Math.round((first / buffer.sampleRate) * 1000)}ms`
        )
    } catch (e) {
        info(
            `VOICE_PREVIEW_TIMING: ${label} could not analyze audio`,
            String(e)
        )
    }
}

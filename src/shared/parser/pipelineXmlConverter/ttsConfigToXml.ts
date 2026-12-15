import { voiceEntries } from 'shared/ttsVoiceSelection'
import { TtsConfig } from 'shared/types/ttsConfig'

function ttsConfigToXml(ttsConfig: TtsConfig): string {
    let xmlString = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
  <config>
    ${voiceEntries(ttsConfig)
        .map(
            (v) => `
            <voice engine="${v.engine}" name="${v.name}" lang="${v.lang}" gender="${v.gender}" priority="${v.priority}"/>`
        )
        .join('')}
  </config>`
    return xmlString
}

export { ttsConfigToXml }

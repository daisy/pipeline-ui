import { EngineProperty } from 'shared/types'
import { TtsConfig } from 'shared/types/ttsConfig'
import { ttsConfigToXml } from './ttsConfigToXml'

/**
 * Convert an EngineProperty to a proper xml string that can be used to update
 * a property on the engine.
 * @param {EngineProperty} prop the property to update
 * @returns {string} an xml string that can be sent to a DP2 1.14.17+ engine for property
 * update
 */
const escapeAttr = (value: string) =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/"/g, '&quot;')

function propertyToXml(prop: EngineProperty): string {
    return `<property xmlns="http://www.daisy.org/ns/pipeline/data" name="${escapeAttr(
        prop.name
    )}" value="${escapeAttr(prop.value == null ? '' : String(prop.value))}"/>`
}

function ttsConfigPropertyToXml(ttsConfig: TtsConfig): string {
    const configXml = ttsConfigToXml(ttsConfig)
        .replace(/^\s*<\?xml[^>]*\?>\s*/, '')
        .replace(/<config(?=[\s>])(?![^>]*\sxmlns=)/, '<config xmlns=""')

    return `<property xmlns="http://www.daisy.org/ns/pipeline/data" name="org.daisy.pipeline.tts.config">${configXml}</property>`
}

export { propertyToXml, ttsConfigPropertyToXml }

import {
    EngineProperty,
    KeyValue,
    Alive,
    PipelineClientCapability,
    PipelineStatus,
    PropertyScope,
    Script,
    Webservice,
} from 'shared/types'
import { info, error } from 'electron-log'
import { pipelineAPI } from '../../apis/pipeline'
import {
    selectPropertyScope,
    selectStatus,
    setAlive,
    setClientCapability,
    setDatatypes,
    setProperties,
    setScripts,
    setStatus,
    setTtsVoices,
} from 'shared/data/slices/pipeline'
import {
    save,
    selectEngineMode,
    setPipelineProperties,
} from 'shared/data/slices/settings'
import { getPipelineInstance } from '../../instance'
import { AbortError } from 'node-fetch'
import { GetStateFunction } from 'shared/types/store'
import { cloudEngineIds } from 'shared/constants'
import { PayloadAction } from '@reduxjs/toolkit'
import { propertiesXmlToJson } from 'shared/parser/pipelineXmlConverter/propertiesXmlToJson'

const embeddedAdminCapability = {
    authentication: 'disabled',
    role: 'admin',
    canUseAdminEndpoints: true,
} as PipelineClientCapability

function externalAdminCapability(alive: Alive): PipelineClientCapability {
    return {
        authentication:
            alive.authentication === false ? 'disabled' : 'authenticated',
        role: 'admin',
        canUseAdminEndpoints: true,
    }
}

function externalRestrictedCapability(
    alive: Alive,
    status?: number
): PipelineClientCapability {
    return {
        authentication:
            alive.authentication === false
                ? 'disabled'
                : status === 401
                  ? 'unauthenticated'
                  : status === 403
                    ? 'authenticated'
                    : 'unknown',
        role: status === 403 ? 'client' : 'unknown',
        canUseAdminEndpoints: false,
    }
}

/**
 * Probe one of the properties endpoints. Returns the properties, or null
 * with the HTTP status when the endpoint is refused or missing.
 */
async function probeProperties(
    webservice: Webservice,
    scope: PropertyScope
): Promise<{ properties: EngineProperty[] | null; status?: number }> {
    const label = scope === 'client' ? 'client' : 'admin'
    let response
    try {
        response = await pipelineAPI.requestProperties(scope)(webservice)
    } catch (err) {
        error('useWebservice', `Could not probe ${label} properties`, err)
        return { properties: null }
    }
    if (response.status !== undefined && response.status >= 400) {
        info(
            'useWebservice',
            `${label} properties not available: HTTP ${response.status} ${response.statusText ?? ''}`.trim()
        )
        return { properties: null, status: response.status }
    }
    return { properties: propertiesXmlToJson(await response.text()) }
}

/**
 * Find out which properties this client can read and set, and return their
 * current values. On an external engine, an admin uses the global admin
 * properties; other clients use their per-client ones (/properties, newer
 * engines).
 */
async function fetchEngineProperties(
    webservice: Webservice,
    alive: Alive,
    dispatch,
    getState: GetStateFunction
): Promise<EngineProperty[] | null> {
    const engineMode = selectEngineMode(getState())

    if (engineMode === 'embedded') {
        dispatch(setClientCapability(embeddedAdminCapability))
        return pipelineAPI.fetchProperties()(webservice)
    }

    const admin = await probeProperties(webservice, 'admin')
    const client = await probeProperties(webservice, 'client')
    const clientProperties = (client.properties ?? []).map((p) => p.name)
    const capability = admin.properties
        ? externalAdminCapability(alive)
        : externalRestrictedCapability(alive, admin.status)
    dispatch(setClientCapability({ ...capability, clientProperties }))

    if (!admin.properties && !client.properties) {
        return null
    }
    // An admin works with the global values (see propertyScope)
    if (admin.properties) {
        return admin.properties
    }
    // A client's own values override the global ones for the same property
    const byName = new Map<string, EngineProperty>()
    for (const p of admin.properties ?? []) byName.set(p.name, p)
    for (const p of client.properties ?? []) byName.set(p.name, p)
    return Array.from(byName.values())
}

function syncAdminProperties(
    properties: EngineProperty[],
    dispatch,
    getState: GetStateFunction
) {
    // Note : here we merge the instance properties
    // with the one extracted from settings
    let ttsSettingsProperties: Array<KeyValue> =
        getState().settings.ttsConfig.ttsEngineProperties
    let aiSettingsProperties: Array<KeyValue> =
        getState().settings.aiEngineProperties
    let settingsProperties: EngineProperty[] = ttsSettingsProperties
        .concat(aiSettingsProperties)
        .map((p) => ({ name: p.key, value: p.value }))

    for (const p of properties) {
        if (settingsProperties.find((p2) => p.name === p2.name) === undefined) {
            settingsProperties.push(p)
        }
    }
    // dispatch to sync the properties
    // in the engine
    // preserve the desc and href values too (they aren't part of settingsProperties)
    let properties_ = settingsProperties.map((p) => {
        let correspondingEngineProp = properties.find((pr) => pr.name == p.name)
        return {
            ...p,
            desc: correspondingEngineProp?.desc ?? '',
            href: correspondingEngineProp?.href ?? '',
        }
    })
    dispatch(setProperties({ values: properties_, sendToAPI: false }))
    // For engines the user has explicitly disconnected (or, for local
    // engines, turned off), send enabled=false to prevent the engine from
    // auto-reconnecting using its persisted state. Cloud engines also get
    // empty credentials; local engines keep their options.
    const ttsEnginesConnected =
        getState().settings.ttsConfig.ttsEnginesConnected
    const ttsEngineProperties =
        getState().settings.ttsConfig.ttsEngineProperties
    const disconnectProps: EngineProperty[] = []
    for (const [engineId, isConnected] of Object.entries(ttsEnginesConnected)) {
        if (!isConnected) {
            ttsEngineProperties
                .filter(
                    (p) =>
                        cloudEngineIds.includes(engineId) &&
                        p.key.startsWith(engineId + '.') &&
                        !p.key.endsWith('.enabled')
                )
                .forEach((p) =>
                    disconnectProps.push({
                        name: p.key,
                        value: '',
                    })
                )
            disconnectProps.push({
                name: engineId + '.enabled',
                value: 'false',
            })
        }
    }
    if (disconnectProps.length > 0) {
        dispatch(
            setProperties({
                values: disconnectProps,
                sendToAPI: true,
            })
        )
    }
}

function refreshTtsVoices(
    webservice: Webservice,
    dispatch,
    getState: GetStateFunction
) {
    pipelineAPI
        .fetchTtsVoices(getState().settings.ttsConfig)(webservice)
        .then((voices) => dispatch(setTtsVoices(voices)))
        .catch((e) => {
            error('useWebservice', 'Could not fetch TTS voices', e)
        })
}

export function useWebservice(
    action: PayloadAction<any>,
    dispatch,
    getState: GetStateFunction
) {
    // Action dispatched when the pipeline instance is launched
    const newWebservice = action.payload as Webservice
    const fetchAlive = pipelineAPI.fetchAlive()
    const fetchScripts = pipelineAPI.fetchAllScripts()
    let maxAttempt = 2
    const loadPipelineData = async (attempt: number) => {
        if (attempt == maxAttempt) {
            error(
                'useWebservice',
                `${maxAttempt} attempts to fetch webservice data failed, stopping pipeline.`,
                'Please check pipeline logs.'
            )
            getPipelineInstance(getState())?.stop(action.payload)
            dispatch(setStatus(PipelineStatus.STOPPED))
            return
        }
        if (selectStatus(getState()) == PipelineStatus.STOPPED) {
            error(
                'useWebservice',
                'Pipeline has been stopped during webservice monitoring.',
                'Please check pipeline logs.'
            )
            return
        } else if (newWebservice) {
            fetchAlive(newWebservice)
                .then(async (alive) => {
                    info('useWebservice', 'Pipeline is ready to be used')
                    if (selectEngineMode(getState()) === 'embedded') {
                        // Save the pipeline properties in settings
                        // and save settings
                        const { onError, onMessage, ...serializable } =
                            getPipelineInstance(getState()).props
                        dispatch(
                            setPipelineProperties({
                                ...serializable,
                                webservice: {
                                    ...newWebservice,
                                    lastStart: Date.now(),
                                },
                            })
                        )
                        dispatch(save())
                    }
                    dispatch(setAlive(alive))
                    const properties = await fetchEngineProperties(
                        newWebservice,
                        alive,
                        dispatch,
                        getState
                    )
                    if (properties) {
                        syncAdminProperties(properties, dispatch, getState)
                        // The embedded engine gets the TTS config at launch
                        // (-Dorg.daisy.pipeline.tts.config); an external engine
                        // only gets it from us, so send it on connect.
                        const ttsConfigScope = selectPropertyScope(
                            getState(),
                            'org.daisy.pipeline.tts.config'
                        )
                        if (
                            selectEngineMode(getState()) === 'external' &&
                            ttsConfigScope
                        ) {
                            await pipelineAPI
                                .setTtsConfigProperty(
                                    getState().settings.ttsConfig,
                                    ttsConfigScope
                                )(newWebservice)
                                .catch((e) =>
                                    error(
                                        'useWebservice',
                                        'Could not send TTS config to the external engine',
                                        e
                                    )
                                )
                        }
                    } else {
                        refreshTtsVoices(newWebservice, dispatch, getState)
                    }
                })
                .then(() => fetchScripts(newWebservice))
                .then((scripts: Array<Script>) =>
                    Promise.all(
                        scripts.map((s) => pipelineAPI.fetchScriptDetails(s)())
                    )
                )
                .then((scripts) => {
                    dispatch(setScripts(scripts))
                    return pipelineAPI.fetchDatatypes()(newWebservice)
                })
                .then((datatypes) =>
                    Promise.all(
                        datatypes.map((d) =>
                            pipelineAPI.fetchDatatypeDetails(d)()
                        )
                    )
                )
                .then((datatypes) => {
                    dispatch(setDatatypes(datatypes))
                })
                .then(() => {
                    info(`Pipeline is running`)
                    dispatch(setStatus(PipelineStatus.RUNNING))
                })
                .catch((e) => {
                    error('useWebservice', e, e.parsedText)
                    if (e instanceof AbortError) {
                        info(
                            `Trying for a new attempt ${attempt} / ${maxAttempt}`
                        )
                        loadPipelineData(attempt + 1)
                    } else if (
                        selectStatus(getState()) == PipelineStatus.RUNNING
                    ) {
                        error(
                            'useWebservice',
                            'Pipeline has stopped working during webservice monitoring.',
                            'Please check pipeline logs.'
                        )
                        dispatch(setStatus(PipelineStatus.STOPPED))
                    } else {
                        // Error during webservice check (possibly pipeline starting), retry in 1 second
                        setTimeout(() => loadPipelineData(0), 1000)
                    }
                })
        }
    }
    // Start pipeline data loading process
    loadPipelineData(0)
}

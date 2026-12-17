import { PayloadAction } from '@reduxjs/toolkit'
import { error, info } from 'electron-log'
import { pipelineAPI } from 'main/data/apis/pipeline'
import {
    selectCanSetProperties,
    selectCanUseAdminEndpoints,
    selectClientCapability,
    selectPropertyScope,
    selectWebservice,
    selectProperties,
    setClientCapability,
    setProperties as setPropertiesAction,
    setTtsEngineState,
    setTtsVoices,
    setOcrServicesState,
} from 'shared/data/slices/pipeline'
import { selectTtsConfig } from 'shared/data/slices/settings'
import {
    EngineProperty,
    OcrServiceState,
    TtsEngineState,
    TtsVoice,
} from 'shared/types'
import { GetStateFunction } from 'shared/types/store'
import { TTS_FUZZY_PROPERTY } from 'shared/constants'
import { propertiesXmlToJson } from 'shared/parser/pipelineXmlConverter/propertiesXmlToJson'

// Properties that connect or disconnect a TTS engine: its credentials
// (e.g. org.daisy.pipeline.tts.google.apikey) and its enabled switch
const isTtsConnectionProperty = (name: string) =>
    name.indexOf('.tts.') >= 0 &&
    (name.indexOf('key') >= 0 || name.endsWith('.enabled'))

export function setProperties(
    action: PayloadAction<any>,
    dispatch,
    getState: GetStateFunction
) {
    if (action.payload.sendToAPI && !selectCanSetProperties(getState())) {
        return
    }

    const webservice = selectWebservice(getState())
    const currentProperties = selectProperties(getState())
    const newProperties = action.payload.values as EngineProperty[]
    let ttsEnginesStatesStart = {
        ...(getState().pipeline.ttsEnginesStates as {
            [key: string]: TtsEngineState
        }),
    }
    //console.log('received new properties', newProperties)
    //console.log('tts states', ttsEnginesStatesStart)
    // for each new property, if the property is a TTS key or region
    // change the corresponding TTS engine state (pipeline.state.ttsEnginesStates)
    // to { connected = false, message = 'Connecting...' }
    for (const prop of newProperties) {
        if (isTtsConnectionProperty(prop.name)) {
            const engineKey = prop.name.split('.').slice(-2)[0]
            // sent along with the credentials when connecting a cloud
            // engine: the credentials already set the state
            const status = ttsEnginesStatesStart[engineKey]?.status
            if (
                prop.name.endsWith('.enabled') &&
                (status === 'connecting' || status === 'disconnecting')
            ) {
                continue
            }
            // enabled=false turns an engine off, like an empty key
            const value =
                prop.name.endsWith('.enabled') && prop.value === 'false'
                    ? ''
                    : prop.value
            if (ttsEnginesStatesStart[engineKey] === undefined) {
                if (value === '') {
                    // empty key provided, no connection
                    ttsEnginesStatesStart[engineKey] = {
                        status: 'disabled',
                        message: 'Disconnected',
                    }
                } else {
                    ttsEnginesStatesStart[engineKey] = {
                        status: 'connecting',
                        message: 'Connecting...',
                    }
                }
            } else {
                switch (ttsEnginesStatesStart[engineKey].status) {
                    case 'available':
                    case 'connecting':
                        if (value === '') {
                            // key removal
                            ttsEnginesStatesStart[engineKey] = {
                                status: 'disconnecting',
                                message: 'Disconnecting...',
                            }
                        } else {
                            // possible key or region change
                            ttsEnginesStatesStart[engineKey] = {
                                status: 'connecting',
                                message: 'Reconnecting...',
                            }
                        }
                        break
                    case 'disabled':
                    case 'disconnecting':
                    default:
                        if (value !== '') {
                            // new key provided for connection
                            ttsEnginesStatesStart[engineKey] = {
                                status: 'connecting',
                                message: 'Connecting...',
                            }
                        }
                        break
                }
            }
        }
    }
    //console.log('tts states starting', ttsEnginesStatesStart)
    dispatch(setTtsEngineState(ttsEnginesStatesStart))
    // remove properties for TTS engines that are disconnected
    let engineIds = Object.keys(
        getState().settings.ttsConfig.ttsEnginesConnected
    )
    let disconnectedEngines = engineIds.filter(
        (id) => !getState().settings.ttsConfig.ttsEnginesConnected[id]
    )
    let newProperties_ = action.payload.sendToAPI
        ? newProperties
        : newProperties.filter(
              (p) =>
                  disconnectedEngines.filter((eId) => p.name.indexOf(eId) != -1)
                      .length == 0
          )

    Promise.all(
        newProperties_.map((prop) => {
            const currProp = currentProperties[prop.name]
            if (currProp) {
                // preserve the desc and href data
                prop.desc = currProp.desc
                prop.href = currProp.href
            }
            if (action.payload.sendToAPI) {
                const scope = selectPropertyScope(getState(), prop.name)
                if (!scope) {
                    info('Not allowed to set the engine property', prop.name)
                    return
                }
                return pipelineAPI.setProperty(prop, scope)(webservice)
            }
        })
    )
        //.then(() => pipelineAPI.fetchProperties()(webservice))
        .then(() => {
            // If voices list is not yet initialised
            // or any of the properties updated is a TTS engine key or
            // enabled property, reload voices list when properties are set
            if (
                getState().pipeline.ttsVoices == null ||
                newProperties.find((p) => isTtsConnectionProperty(p.name)) !==
                    undefined
            ) {
                //console.log('reset voices')
                pipelineAPI
                    .fetchTtsVoices(selectTtsConfig(getState()))(webservice)
                    .then((voices: TtsVoice[]) => {
                        dispatch(setTtsVoices(voices))
                        let ttsEnginesStates = {
                            ...(getState().pipeline.ttsEnginesStates as {
                                [key: string]: TtsEngineState
                            }),
                        }
                        // update working engines
                        for (const voice of voices) {
                            ttsEnginesStates[voice.engine] = {
                                ...ttsEnginesStates[voice.engine],
                                status: 'available',
                                message: 'Connected',
                            }
                        }
                        // update non active expected engines
                        for (const engineKey in ttsEnginesStates) {
                            if (ttsEnginesStates[engineKey].status) {
                                switch (ttsEnginesStates[engineKey].status) {
                                    case 'available':
                                        // If engine was available but has no voices
                                        // in this fetch, it's no longer connected
                                        if (
                                            !voices.find(
                                                (v) => v.engine === engineKey
                                            )
                                        ) {
                                            ttsEnginesStates[engineKey] = {
                                                ...ttsEnginesStates[engineKey],
                                                status: 'disabled',
                                                message: '',
                                            }
                                        }
                                        break
                                    case 'disabled':
                                        // no change
                                        break
                                    case 'disconnecting':
                                        // confirm disconnection
                                        ttsEnginesStates[engineKey] = {
                                            ...ttsEnginesStates[engineKey],
                                            status: 'disabled',
                                            message: 'Disconnected',
                                        }
                                        break
                                    case 'connecting':
                                    default:
                                        // error case when trying to connect
                                        ttsEnginesStates[engineKey] = {
                                            ...ttsEnginesStates[engineKey],
                                            status: 'disabled',
                                            message:
                                                'Could not connect to the engine, please check your credentials or the service status.',
                                        }
                                        break
                                }
                            }
                        }
                        //console.log('tts states starting', ttsEnginesStates)
                        dispatch(setTtsEngineState(ttsEnginesStates))
                        // Re-update states from the engine itself
                        return pipelineAPI.fetchTtsEnginesState()(webservice)
                    })
                    .then((states) => {
                        // update the connectedness field based on whether the connection was successful
                        let ttsConfig_ = { ...getState().settings.ttsConfig }
                        let ttsEnginesConnected_ = {}
                        Object.keys(states).map(
                            (k) =>
                                (ttsEnginesConnected_[
                                    'org.daisy.pipeline.tts.' + k
                                ] = states[k].status == 'available')
                        )
                        ttsConfig_.ttsEnginesConnected = {
                            ...ttsEnginesConnected_,
                        }

                        // Normalize and filter states from the engine:
                        // - 'available' with no voices → downgrade to 'disabled'
                        // - Only dispatch terminal states to avoid intermediate
                        //   engine error messages flashing in the UI
                        Object.keys(states).forEach((k) => {
                            if (states[k].status === 'available') {
                                if (
                                    !getState().pipeline.ttsVoices?.some(
                                        (v) => v.engine === k
                                    )
                                ) {
                                    states[k].status = 'disabled'
                                    states[k].message = ''
                                } else if (!states[k].message) {
                                    states[k].message = 'Connected'
                                }
                            }
                        })
                        const terminalStates = Object.fromEntries(
                            Object.entries(states).filter(([, v]) =>
                                [
                                    'available',
                                    'disabled',
                                    'disconnected',
                                ].includes((v as TtsEngineState).status)
                            )
                        )
                        dispatch(setTtsEngineState(terminalStates))
                    })
            }
        })
        .then(async () => {
            const hasOcrProperties =
                newProperties.find((np) =>
                    np.name.startsWith('org.daisy.pipeline.ocr.')
                ) !== undefined
            // Refresh the OCR services status after the user changes OCR
            // properties, and once at startup (sendToAPI: false is the initial
            // sync; the engine got the properties at launch)
            if (
                BUILD_ENABLE_OCR &&
                (hasOcrProperties || !action.payload.sendToAPI)
            ) {
                await refreshOcrServicesStates(dispatch, getState, webservice)
            }
        })
}

/**
 * The engine only lists the fuzzy voice matching property (#438) once /voices
 * has been requested, so it is missing from the properties read at startup:
 * read it after the voices are loaded.
 */
export async function fetchFuzzyProperty(dispatch, getState: GetStateFunction) {
    const scope = selectCanUseAdminEndpoints(getState()) ? 'admin' : 'client'
    try {
        const response = await pipelineAPI.requestProperties(scope)(
            selectWebservice(getState())
        )
        // refused, or an engine without per-client properties
        if (response.status >= 400) return
        const fuzzy = propertiesXmlToJson(await response.text()).find(
            (p) => p?.name === TTS_FUZZY_PROPERTY
        )
        if (!fuzzy) return // older engine
        const capability = selectClientCapability(getState())
        const clientProperties = capability.clientProperties ?? []
        if (
            scope === 'client' &&
            !clientProperties.includes(TTS_FUZZY_PROPERTY)
        ) {
            dispatch(
                setClientCapability({
                    ...capability,
                    clientProperties: [...clientProperties, TTS_FUZZY_PROPERTY],
                })
            )
        }
        dispatch(setPropertiesAction({ values: [fuzzy], sendToAPI: false }))
    } catch (e) {
        error('Could not fetch the fuzzy voice matching property', e)
    }
}

/**
 * Ask the engine whether each OCR service works with the current properties
 * (it checks the API key with the service) and store the result.
 */
async function refreshOcrServicesStates(
    dispatch,
    getState: GetStateFunction,
    webservice
) {
    let states: { [key: string]: OcrServiceState } | null = null
    try {
        states = await pipelineAPI.fetchOcrServicesState()(webservice)
    } catch (e) {
        states = null
    }
    if (states) {
        dispatch(setOcrServicesState(states))
        return
    }
    // The engine couldn't be asked (request failed, or an engine without the
    // /ocr/services endpoint): don't leave services stuck on "Connecting...".
    const current = getState().pipeline.ocrServicesStates ?? {}
    const unsettled: { [key: string]: OcrServiceState } = {}
    for (const key of Object.keys(current)) {
        if (['connecting', 'disconnecting'].includes(current[key].status)) {
            unsettled[key] = {
                status: 'error',
                message: 'Could not check the connection status',
            }
        }
    }
    if (Object.keys(unsettled).length > 0) {
        dispatch(setOcrServicesState(unsettled))
    }
}

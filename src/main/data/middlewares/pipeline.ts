import {
    useWebservice,
    setScripts,
    setDatatypes,
    removeJob,
    runJob,
    runBatchJobs,
    start,
    stop,
    updateScript,
    updateDatatype,
    removeJobs,
    setProperties,
    requestStylesheetParameters,
    setTtsVoices,
} from 'shared/data/slices/pipeline'
import { save, setTtsConfig } from 'shared/data/slices/settings'
import { updateRenamedVoices } from 'shared/ttsVoiceRenames'

import { Datatype, Job, Script } from 'shared/types'

import { error, info } from 'electron-log'

import { pipelineAPI } from '../apis/pipeline'
import { PayloadAction } from '@reduxjs/toolkit'

import { getPipelineInstance } from '../instance'
import * as actions from './actions'

/**
 * Middleware to fetch data from the pipeline
 * and manage a local pipeline instance
 * @param param0
 * @returns
 */
export function pipelineMiddleware({ getState, dispatch }) {
    return (next) => (action: PayloadAction<any>) => {
        switch (action.type) {
            case start.type:
                getPipelineInstance(getState())?.launch()
                break
            case stop.type:
                getPipelineInstance(getState())?.stop(action.payload)
                break
            case useWebservice.type:
                actions.useWebservice(action, dispatch, getState)
                break
            case setScripts.type:
                break
            case setDatatypes.type:
                break
            case removeJobs.type: // Batch removal of jobs in engine (no state check on removal)
                actions.removeJobs(action)
                break
            case removeJob.type:
                actions.removeJob(action, dispatch, getState)
                break
            case setProperties.type: // Update properties in the engine
                actions.setProperties(action, dispatch, getState)
                break
            case runJob.type:
                actions.runJob(action.payload as Job, dispatch, getState)
                break
            case runBatchJobs.type:
                actions.runBatchJobs(action, dispatch, getState)
                break
            case requestStylesheetParameters.type:
                actions.requestStylesheetParameters(action, dispatch, getState)
                break
            case setTtsVoices.type: {
                // Saved voices the OS has since renamed, or whose TTS engine
                // id changed (osx-speech -> osxspeech), would otherwise show
                // as unavailable: follow the rename.
                const updated = updateRenamedVoices(
                    getState().settings.ttsConfig,
                    action.payload
                )
                if (updated) {
                    info('Updating renamed TTS voices', updated.renames)
                    dispatch(setTtsConfig(updated.ttsConfig))
                    dispatch(save())
                }
                actions.fetchFuzzyProperty(dispatch, getState)
                break
            }
            default:
                if (action.type.startsWith('settings/')) {
                    // FIXME : check if local pipeline props have changed and
                    // if so, recreate a new pipeline instance from it using stop and start
                }
                break
        }
        if (action != null) return next(action)
    }
}

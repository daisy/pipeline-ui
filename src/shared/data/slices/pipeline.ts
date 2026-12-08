import { createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import {
    validateJobRequestAsync,
    validateJobRequestSync,
} from 'renderer/utils/jobRequestValidator'
import * as utils from '../../utils'

import {
    Job,
    PipelineStatus,
    Script,
    Webservice,
    PipelineState,
    JobData,
    JobState,
    JobRequest,
    Datatype,
    JobStatus,
    Alive,
    TtsVoice,
    EngineProperty,
    TtsEngineState,
    OcrServiceState,
    PipelineClientCapability,
    PropertyScope,
} from 'shared/types'
import { RootState } from 'shared/types/store'
import { createAnnouncement } from 'shared/at-announce'

const unknownClientCapability = {
    authentication: 'unknown',
    role: 'unknown',
    canUseAdminEndpoints: false,
    clientProperties: [],
} as PipelineClientCapability

/**
 * Where to set a property on the engine, or null if this client can't set it.
 * The embedded engine uses the global admin properties. On an external engine,
 * an admin's changes go to /admin/properties and apply to everyone. Other
 * clients' changes go to their own /properties, so that one user's keys and
 * voices don't apply to everyone on a shared server.
 */
export function propertyScope(
    engineMode: string | undefined,
    capability: PipelineClientCapability | undefined,
    name: string
): PropertyScope | null {
    if (!BUILD_ENABLE_EXTERNAL_ENGINE || engineMode !== 'external') {
        return 'admin'
    }
    if (capability?.canUseAdminEndpoints) return 'admin'
    if (capability?.clientProperties?.includes(name)) return 'client'
    return null
}

/** Whether this client can set any engine property */
export function canSetProperties(
    engineMode: string | undefined,
    capability: PipelineClientCapability | undefined
) {
    return (
        !BUILD_ENABLE_EXTERNAL_ENGINE ||
        engineMode !== 'external' ||
        !!capability?.canUseAdminEndpoints ||
        (capability?.clientProperties?.length ?? 0) > 0
    )
}

const initialState = {
    status: PipelineStatus.STOPPED,
    webservice: null,
    scripts: [],
    datatypes: [],
    ttsVoices: null,
    jobs: [],
    internalJobCounter: 0,
    selectedJobId: '',
    alive: null,
    clientCapability: unknownClientCapability,
    properties: {},
    ttsEnginesStates: {},
    ocrServicesStates: {},
} as PipelineState

export const pipeline = createSlice({
    name: 'pipeline',
    initialState,
    reducers: {
        setState: (
            state: PipelineState,
            param: PayloadAction<PipelineState>
        ) => {
            if (param.payload.webservice)
                state.webservice = param.payload.webservice
            if (param.payload.status) state.status = param.payload.status
            if (param.payload.jobs) state.jobs = param.payload.jobs
            if (param.payload.scripts) state.scripts = param.payload.scripts
            if (param.payload.ttsVoices)
                state.ttsVoices = param.payload.ttsVoices
            if (param.payload.properties)
                state.properties = param.payload.properties
            if (param.payload.ttsEnginesStates)
                state.ttsEnginesStates = param.payload.ttsEnginesStates
        },
        /**
         * Start the pipeline.
         *
         * (Middleware handled action, that will create an instance from settings if necessary and then start it)
         * @param state
         */
        start: (state: PipelineState, action?: PayloadAction<Webservice>) => {
            if (action.payload) {
                state.webservice = action.payload
            }
        },

        /**
         * Stop the pipeline instance
         *
         * (Middleware handled action)
         * @param state current pipeline state
         * @param action payload with a boolean : if true, then app is closing
         */
        stop: (state: PipelineState, action?: PayloadAction<boolean>) => {},
        /**
         * Set a new webservice to use
         *
         * (Middleware handled action )
         * @param state
         * @param param
         */
        useWebservice: (
            state: PipelineState,
            param: PayloadAction<Webservice>
        ) => {
            state.webservice = param.payload
            state.clientCapability = unknownClientCapability
            state.properties = {}
        },
        setStatus: (
            state: PipelineState,
            param: PayloadAction<PipelineStatus>
        ) => {
            state.status = param.payload
        },
        setScripts: (
            state: PipelineState,
            param: PayloadAction<Array<Script>>
        ) => {
            state.scripts = param.payload
        },
        updateScript: (state: PipelineState, param: PayloadAction<Script>) => {
            state.scripts = state.scripts.map((s: Script) =>
                s.id == param.payload.id ? param.payload : s
            )
        },
        setDatatypes: (
            state: PipelineState,
            param: PayloadAction<Array<Datatype>>
        ) => {
            state.datatypes = param.payload
        },
        updateDatatype: (
            state: PipelineState,
            param: PayloadAction<Datatype>
        ) => {
            state.datatypes = state.datatypes.map((d: Datatype) =>
                d.id == param.payload.id ? param.payload : d
            )
        },
        setTtsVoices: (
            state: PipelineState,
            param: PayloadAction<Array<TtsVoice>>
        ) => {
            state.ttsVoices = param.payload
        },
        setProperties: (
            state: PipelineState,
            param: PayloadAction<{
                values: Array<EngineProperty>
                sendToAPI: boolean
            }>
        ) => {
            // Merge EngineProperty array (retrieved from engine api) into properties map
            state.properties = param.payload.values.reduce(
                (acc, prop) => {
                    acc[prop.name] = prop
                    return acc
                },
                { ...state.properties }
            )
        },
        setJobs: (state: PipelineState, param: PayloadAction<Array<Job>>) => {
            state.jobs = param.payload
        },
        addJob: (state: PipelineState, param: PayloadAction<Job>) => {
            // Avoid duplicated additions
            // internal id is supposed to be unique
            if (
                state.jobs.filter(
                    (j) => j.internalId == param.payload.internalId
                ).length == 0
            ) {
                state.jobs.push(param.payload)
                state.internalJobCounter += 1
            }
        },
        editJob: (state: PipelineState, param: PayloadAction<Job>) => {
            // Create a new job to backup
            const temp = newJob(state)
            // Put the backup (the original job, with its results or errors)
            // just before the job being edited, so that with "edit job on
            // new tab" the two tabs stay next to each other (#340)
            const editedIndex = state.jobs.findIndex(
                (job) => job.internalId == param.payload.internalId
            )
            state.jobs.splice(
                editedIndex == -1 ? state.jobs.length : editedIndex,
                0,
                {
                    ...param.payload,
                    internalId: temp.internalId,
                    invisible: true,
                }
            )
            state.internalJobCounter += 1
            state.jobs = state.jobs.map((job) => {
                if (job.internalId == param.payload.internalId) {
                    job.linkedTo = temp.internalId
                    job.state = JobState.NEW
                    if (job.jobData && job.jobData.results) {
                        job.jobData.results = undefined
                        job.jobData.status = null
                    }
                    if (job.jobRequestError) {
                        job.jobRequestError = undefined
                    }
                }
                return job
            })
        },
        restoreJob: (state: PipelineState, param: PayloadAction<Job>) => {
            const currentJobIndex = state.jobs.findIndex(
                (j) => j.internalId == param.payload.internalId
            )
            const jobToRestore = state.jobs.find(
                (j) => j.internalId == param.payload.linkedTo
            )
            if (currentJobIndex > -1 && jobToRestore) {
                state.jobs[currentJobIndex] = {
                    ...jobToRestore,
                    internalId: param.payload.internalId,
                    invisible: false,
                }
                state.jobs = state.jobs.filter(
                    (job) => job.internalId !== jobToRestore.internalId
                )
            }
        },
        updateJob: (state: PipelineState, param: PayloadAction<Job>) => {
            state.jobs = state.jobs.map((job) => {
                return job.internalId === param.payload.internalId
                    ? param.payload
                    : job
            })
            let announcement = createAnnouncement(
                param.payload,
                state.jobs,
                state.selectedJobId
            )
            if (announcement != '') {
                state.announcement = announcement
            }
        },
        removeJob: (state: PipelineState, param: PayloadAction<Job>) => {
            const searchedJob = param.payload
            if (!searchedJob || !searchedJob.internalId) return
            // reassign the selection if we are removing the selected job
            if (searchedJob.internalId == state.selectedJobId) {
                let selectedJobIndex = state.jobs.findIndex(
                    (j) => j.internalId == state.selectedJobId
                )
                if (selectedJobIndex - 1 >= 0) {
                    selectedJobIndex--
                } else {
                    selectedJobIndex = state.jobs.length - 1
                }
                state.selectedJobId = state.jobs[selectedJobIndex].internalId
            }
            state.jobs = state.jobs.filter(
                (job) => job.internalId !== searchedJob.internalId
            )
            if (state.jobs.length === 0) {
                state.selectedJobId = ''
            }
        },
        removeJobs: (state: PipelineState, param: PayloadAction<Job[]>) => {
            const removedId = param.payload.map((j) => j.internalId)
            state.jobs = state.jobs.filter(
                (j) => !removedId.includes(j.internalId)
            )
            if (state.jobs.length === 0) {
                state.selectedJobId = ''
            } else if (removedId.includes(state.selectedJobId)) {
                state.selectedJobId = state.jobs[0].internalId
            }
        },
        /**
         * Request script options from stylesheet parameters endpoint
         *
         * (Middleware handled action )
         * @param state current pipeline state
         * @param action payload with a boolean : if true, then app is closing
         */
        requestStylesheetParameters: (
            state: PipelineState,
            param: PayloadAction<Job>
        ) => {
            // Handled by the middleware
        },
        runJob: (state: PipelineState, param: PayloadAction<Job>) => {
            if (param.payload.jobRequest) {
                // Retrieve latest JobRequest payload
                // the runAction will be intercepted by the middleware
                // To make the required api calls
                state.jobs = state.jobs.map((job) => {
                    return job.internalId === param.payload.internalId
                        ? {
                              ...job,
                              jobRequest: param.payload.jobRequest,
                          }
                        : job
                })
            }
        },
        runBatchJobs: (state: PipelineState, param: PayloadAction<Job>) => {
            if (param.payload.jobRequest) {
                // TODO is this correct here too as above?
                // Retrieve latest JobRequest payload
                // the runAction will be intercepted by the middleware
                // To make the required api calls
                state.jobs = state.jobs.map((job) => {
                    return job.internalId === param.payload.internalId
                        ? {
                              ...job,
                              jobRequest: param.payload.jobRequest,
                          }
                        : job
                })
            }
        },
        // for the tabbed view and menu list
        // this could have gone in its own state slice but it depends on pipeline.jobs anyway
        // and i'm not sure how redux handles dependent states across slices
        selectJob: (state: PipelineState, param: PayloadAction<Job>) => {
            let job = state.jobs.find(
                (j) => j.internalId == param.payload.internalId
            )
            if (job) {
                state.selectedJobId = job.internalId
            }
        },
        selectNextJob: (
            state: PipelineState,
            param: PayloadAction<boolean | undefined>
        ) => {
            const alsoSelectInvisible = param.payload || false
            let selectedJobIndex = state.jobs.findIndex(
                (j) => j.internalId == state.selectedJobId
            )

            do {
                selectedJobIndex =
                    (state.jobs.length + selectedJobIndex + 1) %
                    state.jobs.length
            } while (
                !alsoSelectInvisible &&
                state.jobs[selectedJobIndex].invisible
            )
            state.selectedJobId = state.jobs[selectedJobIndex].internalId
        },
        selectPrevJob: (
            state: PipelineState,
            param: PayloadAction<boolean | undefined>
        ) => {
            const alsoSelectInvisible = param.payload || false
            let selectedJobIndex = state.jobs.findIndex(
                (j) => j.internalId == state.selectedJobId
            )
            do {
                selectedJobIndex =
                    (state.jobs.length + selectedJobIndex - 1) %
                    state.jobs.length
            } while (
                !alsoSelectInvisible &&
                state.jobs[selectedJobIndex].invisible
            )
            state.selectedJobId = state.jobs[selectedJobIndex].internalId
        },
        setAlive: (state: PipelineState, param: PayloadAction<Alive>) => {
            state.alive = param.payload
        },
        setClientCapability: (
            state: PipelineState,
            param: PayloadAction<PipelineClientCapability>
        ) => {
            state.clientCapability = param.payload
        },
        setTtsEngineState: (
            state: PipelineState,
            param: PayloadAction<{ [engineKey: string]: TtsEngineState }>
        ) => {
            state.ttsEnginesStates = Object.keys(param.payload).reduce(
                (acc, key) => {
                    if (acc[key]) {
                        for (const k in param.payload[key]) {
                            acc[key][k] = param.payload[key][k]
                        }
                    } else {
                        acc[key] = param.payload[key]
                    }
                    return acc
                },
                state.ttsEnginesStates
            )
        },
        // merge the given states into the current ones, per service
        setOcrServicesState: (
            state: PipelineState,
            param: PayloadAction<{ [serviceKey: string]: OcrServiceState }>
        ) => {
            state.ocrServicesStates = {
                ...(state.ocrServicesStates ?? {}),
            }
            for (const key of Object.keys(param.payload)) {
                state.ocrServicesStates[key] = {
                    ...(state.ocrServicesStates[key] ?? {}),
                    ...param.payload[key],
                }
            }
        },
        setAnnouncement: (
            state: PipelineState,
            param: PayloadAction<string>
        ) => {
            state.announcement = param.payload
        },
    },
})

export default pipeline.reducer

export const {
    setState,
    start,
    stop,
    useWebservice,
    setStatus,
    setJobs,
    setScripts,
    updateScript,
    setDatatypes,
    updateDatatype,
    addJob,
    editJob,
    updateJob,
    runJob,
    runBatchJobs,
    restoreJob,
    removeJob,
    removeJobs,
    selectJob,
    selectNextJob,
    selectPrevJob,
    setAlive,
    setClientCapability,
    setTtsVoices,
    setProperties,
    setTtsEngineState,
    setOcrServicesState,
    requestStylesheetParameters,
    setAnnouncement,
} = pipeline.actions

export const selectors = {
    selectPipeline: (s: RootState) => s.pipeline,
    selectStatus: (state: RootState) => state.pipeline.status,
    selectWebservice: (state: RootState) => state.pipeline.webservice,
    selectJobs: (state: RootState) => state.pipeline.jobs,
    selectVisibleJobs: (state: RootState) =>
        state.pipeline.jobs.filter(
            (j) => state.settings.editJobOnNewTab || !j.invisible
        ),
    selectEmptyJobs: (state: RootState) =>
        state.pipeline.jobs.filter(
            (j) => j.state == JobState.NEW && !j.jobRequest
        ),
    selectIncompleteJobs: (state: RootState) =>
        state.pipeline.jobs.filter(
            (j) =>
                !(
                    j.state == JobState.NEW &&
                    j.jobRequest &&
                    (state.settings.editJobOnNewTab || !j.invisible)
                )
        ),
    // Protected jobs are jobs to be confirmed before removal :
    // those are jobs that are visible and are either
    // - prefiled with a jobRequest
    // - have been assigned with some non-empty data (JobRequest or jobData)
    selectProtectedJobs: (state: RootState) =>
        state.pipeline.jobs.filter(
            (j) =>
                (state.settings.editJobOnNewTab || !j.invisible) &&
                ((j.jobRequest != null &&
                    j.jobRequest != ({ nicename: '' } as JobRequest)) ||
                    (j.jobData != null && j.jobData != ({} as JobData))) &&
                !(
                    j.state === JobState.NEW &&
                    utils.isJobUnchanged(j, state.settings)
                ) &&
                !(
                    ((j.jobData?.status &&
                        [
                            JobStatus.ERROR,
                            JobStatus.FAIL,
                            JobStatus.SUCCESS,
                        ].includes(j.jobData.status)) ||
                        !!j.jobRequestError) &&
                    state.settings.confirmOnCloseFinishedJob === false
                )
        ),
    selectRunningJobs: (state: RootState) =>
        state.pipeline.jobs.filter(
            (j) =>
                (state.settings.editJobOnNewTab || !j.invisible) &&
                j.jobData &&
                j.jobData.status &&
                (j.jobData.status == JobStatus.RUNNING ||
                    j.jobData.status == JobStatus.IDLE)
        ),
    selectScripts: (state: RootState) => state.pipeline.scripts,
    selectDatatypes: (state: RootState) => state.pipeline.datatypes,
    selectTtsVoices: (state: RootState) => state.pipeline.ttsVoices ?? [],
    selectProperties: (state: RootState) => state.pipeline.properties,
    selectClientCapability: (state: RootState) =>
        state.pipeline.clientCapability ?? unknownClientCapability,
    selectCanUseAdminEndpoints: (state: RootState) =>
        !BUILD_ENABLE_EXTERNAL_ENGINE ||
        state.settings?.engineMode !== 'external'
            ? true
            : (state.pipeline.clientCapability?.canUseAdminEndpoints ?? false),
    selectCanSetProperties: (state: RootState) =>
        canSetProperties(
            state.settings?.engineMode,
            state.pipeline.clientCapability
        ),
    selectPropertyScope: (state: RootState, name: string) =>
        propertyScope(
            state.settings?.engineMode,
            state.pipeline.clientCapability,
            name
        ),
    newJob: (pipeline: PipelineState) =>
        ({
            internalId: `job-${pipeline.internalJobCounter}`,
            state: JobState.NEW,
            jobRequest: null,
            resultsDownloaded: false,
            logDownloaded: false,
        }) as Job,
    prepareJobRequest: (
        job: Job,
        script: Script,
        datatypes,
        state: RootState
    ) => {
        const hasJobRequestOnScript: Boolean =
            job.jobRequest && job.jobRequest.scriptHref == script?.href
        const scriptInputs = script?.inputs ?? []
        const scriptOptions = script?.options ?? []
        // modifiedJobRequest.validation = [...requestValidationResult]
        let jobRequest = {
            scriptHref: script?.href ?? '',
            inputs: scriptInputs.map((item, index) => {
                return {
                    name: item.name,
                    value:
                        (hasJobRequestOnScript &&
                            job.jobRequest &&
                            job.jobRequest.inputs &&
                            job.jobRequest.inputs[index].value) ||
                        null,
                    type: item.type,
                    isStylesheetParameter: false,
                }
            }),
            options: scriptOptions.map((item, index) => {
                return {
                    name: item.name,
                    value:
                        (hasJobRequestOnScript &&
                            job.jobRequest.options[index].value) ||
                        utils.getStoredOptionValue(
                            script,
                            item,
                            state.settings
                        ) ||
                        item.default ||
                        null,
                    type: item.type,
                    isStylesheetParameter: false,
                }
            }),
            stylesheetParameterOptions: [],
        } as JobRequest
        let validationResults = validateJobRequestSync(
            jobRequest,
            script,
            datatypes
        )
        jobRequest.validation = [...validationResults]
        return jobRequest
    },
}

export const {
    selectPipeline,
    selectStatus,
    selectWebservice,
    selectJobs,
    selectVisibleJobs,
    selectEmptyJobs,
    selectProtectedJobs,
    selectRunningJobs,
    selectIncompleteJobs,
    selectScripts,
    selectDatatypes,
    newJob,
    prepareJobRequest,
    selectTtsVoices,
    selectProperties,
    selectClientCapability,
    selectCanUseAdminEndpoints,
    selectCanSetProperties,
    selectPropertyScope,
} = selectors

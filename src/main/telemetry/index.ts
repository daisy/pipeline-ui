/**
 * Anonymous usage insights (#346): when events are sent, and the consent
 * question. See .claude/plans/346-usage-insights.md.
 */
import { PayloadAction } from '@reduxjs/toolkit'
import { app, BrowserWindow, dialog, nativeTheme } from 'electron'
import { info } from 'electron-log'
import { arch, release, totalmem } from 'os'
import {
    removeJob,
    removeJobs,
    setAlive,
    updateJob,
} from 'shared/data/slices/pipeline'
import {
    save,
    selectEngineMode,
    selectUsageInsights,
    setEngineMode,
    setUsageInsightsConsent,
    setUsageInsightsAskedVersion,
    setUsageInsightsLastVersion,
} from 'shared/data/slices/settings'
import { Alive, Job, JobStatus } from 'shared/types'
import { RootState } from 'shared/types/store'
import {
    initTelemetry,
    queueForLater,
    setConsent,
    setGlobalProperties,
    track,
} from './client'
import { GlobalProperties, SCHEMA_VERSION, TelemetryEvent } from './events'

const PRODUCT_NAME = 'DAISY Pipeline App'
const TERMINAL_STATUSES: string[] = [
    JobStatus.SUCCESS,
    JobStatus.FAIL,
    JobStatus.ERROR,
]

const productVersion = () => BUILD_VERSION || app.getVersion()
const engineMode = (state: RootState): GlobalProperties['engine_mode'] =>
    selectEngineMode(state)
// Time since the app process started
const sinceStart = () => Math.round(process.uptime() * 1000)

let getState: () => RootState
let dispatch: (action: any) => any

// Events of this launch, sent once the user says yes (even later on)
const startupEvents: {
    app_startup?: TelemetryEvent
    engine_ready?: TelemetryEvent
} = {}
const sentThisLaunch = new Set<string>()

const consentGiven = () => selectUsageInsights(getState()).consent === true

function sendStartupEvents() {
    if (!consentGiven()) return
    const { lastVersion } = selectUsageInsights(getState())
    const version = productVersion()
    if (lastVersion !== version && !sentThisLaunch.has('first_launch')) {
        sentThisLaunch.add('first_launch')
        track({
            name: 'first_launch',
            properties: {
                version,
                ...(lastVersion && { previous_version: lastVersion }),
            },
        })
        dispatch(setUsageInsightsLastVersion(version))
        dispatch(save())
    }
    for (const event of Object.values(startupEvents)) {
        if (!sentThisLaunch.has(event.name)) {
            sentThisLaunch.add(event.name)
            track(event)
        }
    }
}

/**
 * Ask on the first run of each app version, until the user answers yes or no
 */
async function askForConsent(window: BrowserWindow) {
    const { consent, askedVersion } = selectUsageInsights(getState())
    const version = productVersion()
    if (consent !== undefined || askedVersion === version) return
    if (!window || window.isDestroyed()) return
    dispatch(setUsageInsightsAskedVersion(version))
    dispatch(save())
    const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Anonymous usage data',
        message: 'Do you want to share anonymous usage data?',
        detail:
            'Sharing anonymous usage data helps DAISY improve your ' +
            'experience with the Pipeline App. Personal and/or identifying ' +
            'information is never shared. Your files are never shared.\n\n' +
            'You can change this at any time in Settings.',
        buttons: ['Share', "Don't share", 'Not now'],
        // Escape is "not now", never "no"
        cancelId: 2,
        noLink: true,
    })
    if (response === 0 || response === 1) {
        dispatch(setUsageInsightsConsent(response === 0))
        dispatch(save())
    }
}

/* Jobs */

type TrackedJob = {
    startedAt: number
    status?: string
    job: Job
}
// By engine job ID, so a re-run counts as a new job
const jobs = new Map<string, TrackedJob>()
const endedJobs = new Set<string>()

/**
 * Names of the options whose value isn't the script's default. Required
 * options and style sheet parameters are left out. Names only, never values.
 */
export function changedOptions(job: Job): string[] {
    const scriptOptions = job.script?.options ?? []
    return (job.jobRequest?.options ?? [])
        .filter((option) => {
            if (option.isStylesheetParameter) return false
            const scriptOption = scriptOptions.find(
                (o) => o.name === option.name
            )
            if (!scriptOption || scriptOption.required) return false
            const value = valueString(option.value)
            if (scriptOption.default === undefined) return value !== ''
            return value !== valueString(scriptOption.default)
        })
        .map((option) => option.name)
}

const valueString = (value: unknown) =>
    Array.isArray(value) ? value.join(',') : String(value ?? '')

function jobEndedEvent(
    jobId: string,
    tracked: TrackedJob,
    finished: boolean
): TelemetryEvent {
    const job = tracked.job
    return {
        name: 'job_ended',
        properties: {
            script_id: job.script?.id ?? job.jobData?.script?.id ?? 'unknown',
            finished,
            status: tracked.status ?? JobStatus.IDLE,
            duration_s: Math.round((Date.now() - tracked.startedAt) / 1000),
            options_changed: changedOptions(job),
        },
    }
}

function jobUpdated(job: Job) {
    const jobId = job?.jobData?.jobId
    if (!jobId || endedJobs.has(jobId)) return
    let tracked = jobs.get(jobId)
    if (!tracked) {
        tracked = { startedAt: Date.now(), job }
        jobs.set(jobId, tracked)
    }
    tracked.job = job
    tracked.status = job.jobData.status ?? tracked.status
    if (TERMINAL_STATUSES.includes(tracked.status)) {
        endedJobs.add(jobId)
        jobs.delete(jobId)
        track(jobEndedEvent(jobId, tracked, true))
    }
}

/** A job closed before it finished */
function jobRemoved(job: Job) {
    const jobId = job?.jobData?.jobId
    const tracked = jobId && jobs.get(jobId)
    if (!tracked) return
    endedJobs.add(jobId)
    jobs.delete(jobId)
    track(jobEndedEvent(jobId, tracked, false))
}

/** Redux middleware: sends events as the store changes */
export function telemetryMiddleware(store) {
    getState = store.getState
    dispatch = store.dispatch
    return (next) => (action: PayloadAction<any>) => {
        const result = next(action)
        try {
            switch (action.type) {
                case updateJob.type:
                    jobUpdated(action.payload)
                    break
                case removeJob.type:
                    jobRemoved(action.payload)
                    break
                case removeJobs.type:
                    ;(action.payload as Job[]).forEach(jobRemoved)
                    break
                case setAlive.type:
                    engineAlive(action.payload)
                    break
                case setEngineMode.type:
                    setGlobalProperties({
                        engine_mode: engineMode(store.getState()),
                    })
                    break
                case setUsageInsightsConsent.type:
                    setConsent(action.payload === true)
                    info(
                        'Usage insights:',
                        action.payload ? 'turned on' : 'turned off'
                    )
                    sendStartupEvents()
                    break
            }
        } catch (e) {
            info('Usage insights: error', String(e))
        }
        return result
    }
}

function engineAlive(alive: Alive) {
    if (!alive?.alive) return
    if (alive.version) setGlobalProperties({ engine_version: alive.version })
    if (startupEvents.engine_ready) return
    startupEvents.engine_ready = {
        name: 'engine_ready',
        properties: {
            duration_ms: sinceStart(),
            engine_mode: engineMode(getState()),
        },
    }
    sendStartupEvents()
}

/** Call once the app is ready, before the engine starts */
export function startTelemetry() {
    setGlobalProperties({
        schema_version: SCHEMA_VERSION,
        product_name: PRODUCT_NAME,
        product_version: productVersion(),
        build_type: BUILD_TYPE,
        arch: arch(),
        os_release: release(),
        totalmem: totalmem(),
        locale: app.getLocale(),
        engine_mode: engineMode(getState()),
    })
    initTelemetry(consentGiven())

    // Jobs still running when the app quits: sent on the next launch
    app.on('before-quit', () => {
        const unfinished = [...jobs.entries()].map(([jobId, tracked]) =>
            jobEndedEvent(jobId, tracked, false)
        )
        jobs.clear()
        queueForLater(unfinished)
    })
}

/** Call when the main window has loaded */
export function mainWindowReady(window: BrowserWindow) {
    askForConsent(window)
    if (startupEvents.app_startup) return
    startupEvents.app_startup = {
        name: 'app_startup',
        properties: {
            duration_ms: sinceStart(),
            platform: process.platform,
            arch: process.arch,
            electron_version: process.versions.electron,
            node_version: process.versions.node,
            theme: nativeTheme.themeSource,
            theme_resolved: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
        },
    }
    sendStartupEvents()
}

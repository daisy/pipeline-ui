import { pipelineMiddleware } from './pipeline'
import { settingsMiddleware } from './settings'
import { updateMiddleware } from './update'
import { telemetryMiddleware } from 'main/telemetry'

export const middlewares = [
    settingsMiddleware,
    pipelineMiddleware,
    updateMiddleware,
    telemetryMiddleware,
]

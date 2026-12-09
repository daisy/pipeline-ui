/**
 * Every usage insights event and property the app sends (#346).
 *
 * Never add file names, paths, document content, server addresses, API keys,
 * user names or option values.
 */

import { EngineConnectionMode } from 'shared/types'

/** Bump when the events or their properties change */
export const SCHEMA_VERSION = 1

export type GlobalProperties = {
    schema_version: number
    product_name: string
    product_version: string
    build_type: typeof BUILD_TYPE
    arch: string
    os_release: string
    totalmem: number
    locale: string
    engine_mode: EngineConnectionMode
    engine_version?: string
}

export type TelemetryEvent =
    | {
          name: 'first_launch'
          properties: { version: string; previous_version?: string }
      }
    | {
          name: 'app_startup'
          properties: {
              duration_ms: number
              platform: string
              arch: string
              electron_version: string
              node_version: string
              theme: string
              theme_resolved: 'dark' | 'light'
          }
      }
    | {
          name: 'engine_ready'
          properties: {
              duration_ms: number
              engine_mode: GlobalProperties['engine_mode']
          }
      }
    | {
          name: 'job_ended'
          properties: {
              script_id: string
              finished: boolean
              status: string
              duration_s?: number
              options_changed: string[]
          }
      }

export type TelemetryEventName = TelemetryEvent['name']

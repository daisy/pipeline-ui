/**
 * Events that could not be sent (offline), kept on disk until the next try.
 * Based on the DAISY proof-of-concept app's eventQueue.ts.
 */
import { app } from 'electron'
import { readFileSync, unlinkSync, writeFileSync } from 'fs'
import { resolve } from 'path'
import { warn } from 'electron-log'

export type QueuedEvent = {
    name: string
    properties: Record<string, unknown>
    queuedAt: number
}

/** Oldest events are dropped past this */
const MAX_QUEUED_EVENTS = 500

const queuePath = () =>
    resolve(app.getPath('userData'), 'usage-insights-queue.json')

export function readQueue(): QueuedEvent[] {
    try {
        const events = JSON.parse(readFileSync(queuePath(), 'utf8'))
        return Array.isArray(events) ? events : []
    } catch {
        return []
    }
}

export function writeQueue(events: QueuedEvent[]) {
    try {
        if (events.length === 0) {
            unlinkSync(queuePath())
        } else {
            writeFileSync(
                queuePath(),
                JSON.stringify(events.slice(-MAX_QUEUED_EVENTS)),
                'utf8'
            )
        }
    } catch (e) {
        if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') {
            warn('Usage insights: could not write the event queue', String(e))
        }
    }
}

export function enqueue(events: QueuedEvent[]) {
    if (events.length === 0) return
    writeQueue([...readQueue(), ...events])
}

export function clearQueue() {
    writeQueue([])
}

/**
 * The only file that knows about OpenPanel, so another service can replace it
 * (daisy/telemetry#12).
 *
 * Nothing is sent, or queued, unless the user said yes.
 */
import { OpenPanel } from '@openpanel/sdk'
import { app } from 'electron'
import { info, warn } from 'electron-log'
import { addRedactedValue } from 'main/logRedaction'
import { GlobalProperties, TelemetryEvent } from './events'
import {
    clearQueue,
    enqueue,
    QueuedEvent,
    readQueue,
    writeQueue,
} from './queue'

const DEFAULT_API_URL = 'https://api.openpanel.dev'
// Lets DAISY replace the credentials remotely if they're abused, as in Ace
const REMOTE_CONFIG_URL =
    'https://raw.githubusercontent.com/daisy/pipeline-ui/main/openpanel_telemetry.json'
const REMOTE_CONFIG_ID = 'org.daisy.pipeline.app'
const REMOTE_CONFIG_TIMEOUT_MS = 5000
const RETRY_INTERVAL_MS = 60_000

type Credentials = { clientId: string; clientSecret: string; apiUrl: string }

let consent = false
let globals: Partial<GlobalProperties> = {}
let client: OpenPanel | null = null
let credentials: Promise<Credentials | null> | null = null
let flushing = false
let loggedSendFailure = false

/**
 * The client secret ships encoded, as in Ace (daisy/ace f2f9324): each digit
 * and lowercase letter after `sec_` is shifted by an amount derived from the
 * client ID. It only stops casual copying; it isn't encryption.
 */
function deriveShift(clientId: string) {
    let sum = 0
    for (let i = 0; i < clientId.length; i++) sum += clientId.charCodeAt(i)
    return (sum % 25) + 1
}
function shiftChar(char: string, shift: number) {
    const code = char.charCodeAt(0)
    if (code >= 97 && code <= 122) {
        return String.fromCharCode(
            ((((code - 97 + shift) % 26) + 26) % 26) + 97
        )
    }
    if (code >= 48 && code <= 57) {
        return String.fromCharCode(
            ((((code - 48 + shift) % 10) + 10) % 10) + 48
        )
    }
    return char
}
function decode(encodedSecret: string, clientId: string) {
    const shift = -deriveShift(clientId)
    return (
        'sec_' +
        encodedSecret
            .replace(/^sec_/, '')
            .split('')
            .map((c) => shiftChar(c, shift))
            .join('')
    )
}

function builtInCredentials(): Credentials | null {
    if (!BUILD_OPENPANEL_CLIENT_ID || !BUILD_OPENPANEL_CLIENT_SECRET) {
        return null
    }
    return {
        clientId: BUILD_OPENPANEL_CLIENT_ID,
        clientSecret: BUILD_OPENPANEL_CLIENT_SECRET,
        apiUrl: DEFAULT_API_URL,
    }
}

/** The remote override, if DAISY published one; never logged */
async function remoteCredentials(): Promise<Partial<Credentials> | null> {
    try {
        const response = await fetch(REMOTE_CONFIG_URL, {
            signal: AbortSignal.timeout(REMOTE_CONFIG_TIMEOUT_MS),
        })
        if (!response.ok) return null
        const json = await response.json()
        if (json?.id !== REMOTE_CONFIG_ID) return null
        const remote: Partial<Credentials> = {}
        if (
            json.DAISY_PIPELINE_OPENPANEL_TELEMETRY_CLIENT_ID &&
            json.DAISY_PIPELINE_OPENPANEL_TELEMETRY_CLIENT_SECRET
        ) {
            remote.clientId = json.DAISY_PIPELINE_OPENPANEL_TELEMETRY_CLIENT_ID
            remote.clientSecret =
                json.DAISY_PIPELINE_OPENPANEL_TELEMETRY_CLIENT_SECRET
        }
        if (json.DAISY_PIPELINE_OPENPANEL_TELEMETRY_URL) {
            remote.apiUrl = json.DAISY_PIPELINE_OPENPANEL_TELEMETRY_URL
        }
        info('Usage insights: using the remote OpenPanel configuration')
        return remote
    } catch {
        return null
    }
}

/** Credentials are only looked up once the user has said yes */
function getCredentials() {
    if (!credentials) {
        credentials = (async () => {
            const builtIn = builtInCredentials()
            const remote = await remoteCredentials()
            const merged = { ...builtIn, ...remote } as Credentials
            if (!merged.clientId || !merged.clientSecret) {
                info(
                    'Usage insights: no OpenPanel credentials, nothing is sent'
                )
                return null
            }
            merged.apiUrl = merged.apiUrl || DEFAULT_API_URL
            merged.clientSecret = decode(merged.clientSecret, merged.clientId)
            addRedactedValue(merged.clientSecret)
            return merged
        })()
    }
    return credentials
}

async function getClient() {
    if (client) return client
    const creds = await getCredentials()
    if (!creds || client) return client
    client = new OpenPanel({
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        apiUrl: creds.apiUrl,
    })
    // OpenPanel works out the OS fields from the user agent
    client.api.addHeader('user-agent', app.userAgentFallback)
    return client
}

/** Send one event; true if OpenPanel took it */
async function send(
    name: string,
    properties: Record<string, unknown>
): Promise<boolean> {
    const op = await getClient()
    if (!op || !consent) return false
    try {
        const result = await op.track(name, properties)
        // The SDK answers null when offline, or when the credentials are
        // rejected (HTTP 401)
        if (result !== null) return true
    } catch {
        // treated as a failure below
    }
    if (!loggedSendFailure) {
        loggedSendFailure = true
        warn(
            'Usage insights: OpenPanel did not take the events',
            '(offline, or it rejected the client credentials); they are queued'
        )
    }
    return false
}

/** Retry the queued events, oldest first */
export async function flushQueue() {
    if (!consent || flushing) return
    const queued = readQueue()
    if (queued.length === 0) return
    flushing = true
    try {
        const remaining: QueuedEvent[] = []
        for (const event of queued) {
            const sent =
                remaining.length === 0 &&
                (await send(event.name, {
                    ...event.properties,
                    // OpenPanel records the event at this time
                    __timestamp: new Date(event.queuedAt).toISOString(),
                }))
            if (!sent) remaining.push(event)
        }
        if (!consent) return
        // Keep anything queued while flushing
        const added = readQueue().slice(queued.length)
        writeQueue([...remaining, ...added])
        const sentCount = queued.length - remaining.length
        if (sentCount > 0) {
            info(
                `Usage insights: sent ${sentCount} queued event(s),`,
                `${remaining.length + added.length} still queued`
            )
        }
    } finally {
        flushing = false
    }
}

/** Properties sent with every event */
export function setGlobalProperties(properties: Partial<GlobalProperties>) {
    globals = { ...globals, ...properties }
}

function withGlobals(event: TelemetryEvent): Record<string, unknown> {
    return { ...globals, ...event.properties }
}

/** Send an event, or queue it if it can't be sent now */
export async function track(event: TelemetryEvent) {
    if (!consent) return
    const properties = withGlobals(event)
    const sent = await send(event.name, properties)
    if (!sent && consent && (await getCredentials())) {
        enqueue([{ name: event.name, properties, queuedAt: Date.now() }])
    }
}

/**
 * Queue events without sending them, for when the app is quitting. They're
 * sent on the next launch.
 */
export function queueForLater(events: TelemetryEvent[]) {
    if (!consent || !builtInCredentials()) return
    enqueue(
        events.map((event) => ({
            name: event.name,
            properties: withGlobals(event),
            queuedAt: Date.now(),
        }))
    )
}

export function setConsent(granted: boolean) {
    consent = granted
    if (granted) {
        flushQueue()
    } else {
        clearQueue()
    }
}

let retryTimer: NodeJS.Timeout | null = null

export function initTelemetry(granted: boolean) {
    if (!builtInCredentials()) {
        info('Usage insights: no OpenPanel credentials in this build')
    }
    setConsent(granted)
    if (!retryTimer) {
        retryTimer = setInterval(() => flushQueue(), RETRY_INTERVAL_MS)
        retryTimer.unref()
    }
}

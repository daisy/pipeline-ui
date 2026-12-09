import log from 'electron-log'

// Property names whose values are secrets, e.g.
// org.daisy.pipeline.tts.google.apikey, org.daisy.pipeline.tts.aws.secretkey
const SECRET_NAME = String.raw`[\w.-]*(?:key|secret)`
const MASK = '***'

const patterns: Array<[RegExp, string]> = [
    // engine command line: -Dorg.daisy.pipeline.tts.azure.key=VALUE
    [new RegExp(String.raw`(-D${SECRET_NAME}=)[^\s"]+`, 'gi'), `$1${MASK}`],
    // settings JSON: {"key":"org...apikey","value":"VALUE"}
    [
        new RegExp(
            String.raw`("key"\s*:\s*"${SECRET_NAME}"\s*,\s*"value"\s*:\s*")[^"]+`,
            'gi'
        ),
        `$1${MASK}`,
    ],
    // property XML, possibly JSON-escaped: name="org...apikey" value="VALUE"
    [
        new RegExp(
            String.raw`(name=\\?"${SECRET_NAME}\\?"\s+value=\\?")[^"\\]+`,
            'gi'
        ),
        `$1${MASK}`,
    ],
    // external engine credentials in settings: "secret":"VALUE"
    [/("secret"\s*:\s*")[^"]+/gi, `$1${MASK}`],
]

// Exact values to mask wherever they appear (e.g. the OpenPanel secret)
const redactedValues = new Set<string>()

/** Mask this value in every later log message */
export function addRedactedValue(value: string) {
    if (value) redactedValues.add(value)
}

/** Mask API keys and secrets in a log message */
export function redactSecrets(text: string): string {
    let redacted = patterns.reduce((t, [re, by]) => t.replace(re, by), text)
    for (const value of redactedValues) {
        redacted = redacted.split(value).join(MASK)
    }
    return redacted
}

function redactItem(item: unknown): unknown {
    if (typeof item === 'string') return redactSecrets(item)
    if (item && typeof item === 'object' && !(item instanceof Error)) {
        try {
            const json = JSON.stringify(item)
            const redacted = redactSecrets(json)
            if (redacted !== json) return redacted
        } catch {
            // not serializable: leave it as it is
        }
    }
    return item
}

/** Mask secrets in every message, from main and renderer, before it's written */
export function installLogRedaction() {
    log.hooks.push((message) => {
        message.data = message.data.map(redactItem)
        return message
    })
}

require('dotenv').config()
const { defineConfig } = require('electron-vite')
const { basename, resolve, sep } = require('path')
const { cpSync, existsSync, readdirSync, rmSync } = require('fs')
const react = require('@vitejs/plugin-react')

const { APP_CONFIG } = require('./app.config')
const {
    getExperimentalReleaseInfo,
    getSnapshotInfo,
} = require('./build-snapshot-info')

const isDev = process.env.NODE_ENV !== 'production'
const isDevBuild = process.env.DEV_BUILD === 'true'
const isExperimentalReleaseBuild =
    process.env.EXPERIMENTAL_RELEASE_BUILD === 'true'

const featureFlagEnabled = (name) =>
    process.env[name] !== undefined ? process.env[name] === 'true' : isDev

// Test snapshots (package.yml, [test-snapshot]) leave OCR out until the
// engine's /ocr/scripts works again; dev snapshots and dev mode keep it
const isTestSnapshot = process.env.TEST_SNAPSHOT === 'true'
const enableOcr = !isTestSnapshot && featureFlagEnabled('ENABLE_OCR')
const enableExternalEngine = featureFlagEnabled('ENABLE_EXTERNAL_ENGINE')
// The EPUB to web book engine module (bin/modules/prebuild/webbook-module.js)
const enableWebbook = featureFlagEnabled('ENABLE_WEBBOOK')
// Its jars, under the current name and the old one (epub-to-webbook)
const isWebbookJar = (name) => /^epub3?-to-webbook-.*\.jar$/.test(name)
// The engine folder with what it needs to run (ffmpeg)
const webbookDir = resolve(APP_CONFIG.FOLDERS.RESOURCES, 'daisy-pipeline', 'webbook')
const isWebbookFile = (file) =>
    isWebbookJar(basename(file)) ||
    resolve(file) === webbookDir ||
    resolve(file).startsWith(webbookDir + sep)

// Usage insights (#346): OpenPanel credentials from the environment or .env,
// exactly as OpenPanel shows them. The secret ships encoded, as in Ace
// (src/main/telemetry/client.ts decodes it). Without them nothing is sent.
const openPanelClientId = process.env.OPENPANEL_CLIENT_ID || ''
const openPanelClientSecret = process.env.OPENPANEL_CLIENT_SECRET || ''
const encodeOpenPanelSecret = (secret, clientId) => {
    let sum = 0
    for (let i = 0; i < clientId.length; i++) sum += clientId.charCodeAt(i)
    const shift = (sum % 25) + 1
    const shiftChar = (c) => {
        const code = c.charCodeAt(0)
        if (code >= 97 && code <= 122)
            return String.fromCharCode(((code - 97 + shift) % 26) + 97)
        if (code >= 48 && code <= 57)
            return String.fromCharCode(((code - 48 + shift) % 10) + 48)
        return c
    }
    return (
        'sec_' + secret.replace(/^sec_/, '').split('').map(shiftChar).join('')
    )
}
const hasOpenPanelCredentials = !!(openPanelClientId && openPanelClientSecret)
// Sent with every usage insights event, to tell official releases apart from
// test builds (all builds report to the same OpenPanel project)
const buildType = isExperimentalReleaseBuild
    ? 'experimental'
    : isDevBuild && isTestSnapshot
      ? 'test-snapshot'
      : isDevBuild && isDev
        ? 'dev'
        : isDevBuild
          ? 'snapshot'
          : 'release'

const buildVersion = isExperimentalReleaseBuild
    ? (() => {
          const { releaseName } = getExperimentalReleaseInfo()
          return releaseName
      })()
    : isDevBuild
      ? (() => {
            const { releaseName } = getSnapshotInfo()
            return releaseName
        })()
      : undefined
const buildDescription =
    !isExperimentalReleaseBuild && isDevBuild
        ? (() => {
              const { releaseDescription } = getSnapshotInfo()
              return releaseDescription
          })()
        : undefined

console.log('Build options:')
console.log('  LOG_LEVEL:              ', process.env.LOG_LEVEL || '(default: info)')
console.log('  TEST_SNAPSHOT:          ', isTestSnapshot)
console.log('  ENABLE_OCR:             ', enableOcr)
console.log('  ENABLE_EXTERNAL_ENGINE: ', enableExternalEngine)
console.log('  ENABLE_WEBBOOK:         ', enableWebbook)
console.log(
    '  OPENPANEL credentials:  ',
    hasOpenPanelCredentials ? 'set' : '(none: usage insights send nothing)'
)
console.log('  BUILD_TYPE:             ', buildType)
console.log('  BUILD_VERSION:          ', buildVersion || '(from package.json)')
console.log('  BUILD_DETAILS:          ', buildDescription || '(none)')

module.exports = defineConfig({
    main: {
        resolve: {
            alias: {
                main: resolve('src/main'),
                shared: resolve('src/shared'),
                '~': resolve('.'),
            },
        },
        define: {
            BUILD_LOG_LEVEL: JSON.stringify(process.env.LOG_LEVEL),
            BUILD_ENABLE_OCR: enableOcr,
            BUILD_ENABLE_EXTERNAL_ENGINE: enableExternalEngine,
            BUILD_VERSION: JSON.stringify(buildVersion),
            BUILD_TYPE: JSON.stringify(buildType),
            BUILD_OPENPANEL_CLIENT_ID: JSON.stringify(
                hasOpenPanelCredentials ? openPanelClientId : ''
            ),
            BUILD_OPENPANEL_CLIENT_SECRET: JSON.stringify(
                hasOpenPanelCredentials
                    ? encodeOpenPanelSecret(
                          openPanelClientSecret,
                          openPanelClientId
                      )
                    : ''
            ),
        },
        plugins: [
            {
                name: 'copy-resources',
                closeBundle() {
                    const src = resolve(APP_CONFIG.FOLDERS.RESOURCES)
                    if (existsSync(src)) {
                        cpSync(src, resolve('out/resources'), {
                            recursive: true,
                            // Leave the web book module out unless enabled
                            filter: (file) =>
                                enableWebbook || !isWebbookFile(file),
                        })
                        if (!enableWebbook) {
                            // Remove a copy left by an earlier build
                            const modules = resolve(
                                'out/resources/daisy-pipeline/modules'
                            )
                            if (existsSync(modules)) {
                                readdirSync(modules)
                                    .filter(isWebbookJar)
                                    .forEach((name) =>
                                        rmSync(resolve(modules, name))
                                    )
                            }
                            rmSync(
                                resolve('out/resources/daisy-pipeline/webbook'),
                                { recursive: true, force: true }
                            )
                        }
                    } else {
                        console.warn('Resources not found, skipping copy:', src)
                    }
                },
            },
        ],
    },

    preload: {
        build: {
            rollupOptions: {
                external: ['electron'],
                input: {
                    bridge: resolve(APP_CONFIG.FOLDERS.ENTRY_POINTS.BRIDGE),
                },
                output: {
                    format: 'cjs',
                    entryFileNames: '[name].js',
                },
            },
        },
        resolve: {
            alias: {
                shared: resolve('src/shared'),
                '~': resolve('.'),
            },
        },
        define: {
            BUILD_ENABLE_EXTERNAL_ENGINE: enableExternalEngine,
        },
    },

    renderer: {
        root: resolve('src/renderer'),
        build: {
            rollupOptions: {
                input: resolve(APP_CONFIG.FOLDERS.INDEX_HTML),
            },
        },
        resolve: {
            alias: {
                renderer: resolve('src/renderer'),
                shared: resolve('src/shared'),
                '~': resolve('.'),
            },
        },
        define: {
            'process.platform': JSON.stringify(process.platform),
            BUILD_ENABLE_OCR: enableOcr,
            BUILD_ENABLE_EXTERNAL_ENGINE: enableExternalEngine,
            BUILD_DETAILS: JSON.stringify(buildDescription),
            BUILD_VERSION: JSON.stringify(buildVersion),
        },
        plugins: [react()],
        server: {
            port: 4927,
        },
    },
})

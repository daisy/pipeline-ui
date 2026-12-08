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

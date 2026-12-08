/**
 * Add the EPUB 3 to web book module (daisy/accessible-books-in-browsers) to the
 * bundled engine, so that its script (epub3-to-webbook) is in the engine's
 * script list, along with the ffmpeg it needs to process narration.
 *
 * The app puts every jar in the engine's `modules` folder on the classpath
 * (src/main/pipeline/pipeline.ts), so copying the jar there is enough.
 * The module brings its own converter; it runs it with Node, which the app
 * provides by running Electron as Node (see webbookEnvironment in
 * src/main/pipeline/pipeline.ts).
 *
 * ffmpeg goes in the engine's `webbook/ffmpeg/<platform>-<arch>` folders, one
 * per architecture the app is built for on this platform.
 * buildtools/webbook-afterpack.js keeps only the packaged architecture's.
 *
 * Only experimental builds ship it: electron.vite.config.js leaves the jar and
 * ffmpeg out of the app unless ENABLE_WEBBOOK is on (dev, debug and
 * experimental builds).
 *
 * Usage: node bin/modules/prebuild/webbook-module.js <engine folder>
 *
 * Environment:
 * - WEBBOOK_MODULE_JAR=/path/to/module.jar: use a locally built jar instead of
 *   the release asset (no checksum check).
 * - WEBBOOK_MODULE=off: leave the module out.
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

// The release asset to bundle. Update all three together.
const RELEASE = {
    url: 'https://github.com/daisy/accessible-books-in-browsers/releases/download/pipeline-module-v0.1.0/epub3-to-webbook-0.1.0.jar',
    file: 'epub3-to-webbook-0.1.0.jar',
    sha256: '2aafb24d75b27abb8e4e612d864dac94785d2f41c6f079e2f03126b986da9bdb',
}

// ffmpeg builds from ffmpeg-static (GPL), the same release the converter's
// ffmpeg-static dependency uses. The checksums are GitHub's asset digests:
// gz for the download, binary for the unpacked file.
const FFMPEG = {
    url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1',
    builds: {
        'darwin-arm64': {
            gz: '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa',
            binary: 'a90e3db6a3fd35f6074b013f948b1aa45b31c6375489d39e572bea3f18336584',
        },
        'darwin-x64': {
            gz: '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106',
            binary: 'ebdddc936f61e14049a2d4b549a412b8a40deeff6540e58a9f2a2da9e6b18894',
        },
        'win32-x64': {
            gz: '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77',
            binary: '04e1307997530f9cf2fe35cba2ca7e8875ca91da02f89d6c7243df819c94ad00',
        },
    },
}

// The module's jars, under its current name and its old one (epub-to-webbook)
const isModuleJar = (name) => /^epub3?-to-webbook-.*\.jar$/.test(name)

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')

async function download(url) {
    const response = await fetch(url)
    if (!response.ok) {
        throw new Error(`Could not download ${url}: HTTP ${response.status}`)
    }
    return Buffer.from(await response.arrayBuffer())
}

function checkSum(data, expected, name) {
    const actual = sha256(data)
    if (actual !== expected) {
        throw new Error(
            `Checksum mismatch for ${name}: expected ${expected}, got ${actual}`
        )
    }
}

/** Add the module jar. Returns false if it is left out. */
async function addJar(engineDir) {
    const modulesDir = path.join(engineDir, 'modules')
    fs.mkdirSync(modulesDir, { recursive: true })
    // Remove earlier copies, so that the engine loads only one
    for (const name of fs.readdirSync(modulesDir).filter(isModuleJar)) {
        fs.rmSync(path.join(modulesDir, name))
    }

    const localJar = process.env.WEBBOOK_MODULE_JAR
    if (localJar) {
        const target = path.join(modulesDir, path.basename(localJar))
        fs.copyFileSync(localJar, target)
        console.info(`Web book module: copied local ${localJar}`)
        return true
    }
    if (!RELEASE.url) {
        console.info('Web book module: no release configured, left out')
        return false
    }
    const data = await download(RELEASE.url)
    checkSum(data, RELEASE.sha256, RELEASE.file)
    fs.writeFileSync(path.join(modulesDir, RELEASE.file), data)
    console.info(`Web book module: added ${RELEASE.file}`)
    return true
}

/** The builds for the architectures the app is built for on this platform */
function ffmpegBuilds() {
    if (process.platform === 'darwin') return ['darwin-arm64', 'darwin-x64']
    if (process.platform === 'win32') return ['win32-x64']
    return []
}

async function addFfmpeg(engineDir) {
    const ffmpegDir = path.join(engineDir, 'webbook', 'ffmpeg')
    const builds = ffmpegBuilds()
    if (builds.length === 0) {
        console.info(`Web book module: no ffmpeg for ${process.platform}`)
        return
    }
    for (const build of builds) {
        const { gz, binary } = FFMPEG.builds[build]
        const dir = path.join(ffmpegDir, build)
        const file = path.join(
            dir,
            build.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg'
        )
        if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === binary) {
            console.info(`Web book module: ffmpeg ${build} already there`)
            continue
        }
        const data = await download(`${FFMPEG.url}/ffmpeg-${build}.gz`)
        checkSum(data, gz, `ffmpeg-${build}.gz`)
        const unpacked = zlib.gunzipSync(data)
        checkSum(unpacked, binary, `ffmpeg-${build}`)
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(file, unpacked, { mode: 0o755 })
        fs.chmodSync(file, 0o755)
        // ffmpeg's license and build details, shipped with the binary
        for (const doc of ['LICENSE', 'README']) {
            fs.writeFileSync(
                path.join(dir, doc),
                await download(`${FFMPEG.url}/${build}.${doc}`)
            )
        }
        console.info(`Web book module: added ffmpeg ${build}`)
    }
}

async function main() {
    const engineDir = process.argv[2]
    if (!engineDir || !fs.existsSync(engineDir)) {
        throw new Error(`Engine folder not found: ${engineDir}`)
    }
    const webbookDir = path.join(engineDir, 'webbook')
    if (process.env.WEBBOOK_MODULE === 'off') {
        const modulesDir = path.join(engineDir, 'modules')
        if (fs.existsSync(modulesDir)) {
            for (const name of fs.readdirSync(modulesDir).filter(isModuleJar)) {
                fs.rmSync(path.join(modulesDir, name))
            }
        }
        fs.rmSync(webbookDir, { recursive: true, force: true })
        console.info('Web book module: left out (WEBBOOK_MODULE=off)')
        return
    }
    if (await addJar(engineDir)) {
        await addFfmpeg(engineDir)
    } else {
        fs.rmSync(webbookDir, { recursive: true, force: true })
    }
}

main().catch((err) => {
    console.error(err.message ?? err)
    process.exit(1)
})

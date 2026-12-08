/**
 * Add the EPUB to web book module (daisy/accessible-books-in-browsers) to the
 * bundled engine, so that its script is in the engine's script list.
 *
 * The app puts every jar in the engine's `modules` folder on the classpath
 * (src/main/pipeline/pipeline.ts), so copying the jar there is enough.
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

// The release asset to bundle. Update all three together.
const RELEASE = {
    url: '', // e.g. https://github.com/daisy/accessible-books-in-browsers/releases/download/<tag>/<file>.jar
    file: '', // the jar's file name
    sha256: '', // shasum -a 256 <file>.jar
}

async function main() {
    const engineDir = process.argv[2]
    if (!engineDir || !fs.existsSync(engineDir)) {
        throw new Error(`Engine folder not found: ${engineDir}`)
    }
    if (process.env.WEBBOOK_MODULE === 'off') {
        console.info('Web book module: left out (WEBBOOK_MODULE=off)')
        return
    }
    const modulesDir = path.join(engineDir, 'modules')
    fs.mkdirSync(modulesDir, { recursive: true })

    const localJar = process.env.WEBBOOK_MODULE_JAR
    if (localJar) {
        const target = path.join(modulesDir, path.basename(localJar))
        fs.copyFileSync(localJar, target)
        console.info(`Web book module: copied local ${localJar}`)
        return
    }
    if (!RELEASE.url) {
        console.info('Web book module: no release configured, left out')
        return
    }

    const response = await fetch(RELEASE.url)
    if (!response.ok) {
        throw new Error(
            `Could not download ${RELEASE.url}: HTTP ${response.status}`
        )
    }
    const data = Buffer.from(await response.arrayBuffer())
    const sha256 = crypto.createHash('sha256').update(data).digest('hex')
    if (sha256 !== RELEASE.sha256) {
        throw new Error(
            `Checksum mismatch for ${RELEASE.file}: expected ${RELEASE.sha256}, got ${sha256}`
        )
    }
    fs.writeFileSync(path.join(modulesDir, RELEASE.file), data)
    console.info(`Web book module: added ${RELEASE.file}`)
}

main().catch((err) => {
    console.error(err.message ?? err)
    process.exit(1)
})

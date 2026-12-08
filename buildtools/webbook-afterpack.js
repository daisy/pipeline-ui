/**
 * The web book module's ffmpeg comes in one folder per architecture
 * (bin/modules/prebuild/webbook-module.js). Keep only the packaged
 * architecture's, before the app is signed.
 */
const fs = require('fs')
const path = require('path')
const { Arch } = require('builder-util')

exports.default = async function keepPackagedFfmpeg(context) {
    const { appOutDir, electronPlatformName, packager } = context
    const ffmpegDir = path.join(
        packager.getResourcesDir(appOutDir),
        'app.asar.unpacked',
        'resources',
        'daisy-pipeline',
        'webbook',
        'ffmpeg'
    )
    if (!fs.existsSync(ffmpegDir)) return

    const keep = `${electronPlatformName}-${Arch[context.arch]}`
    for (const build of fs.readdirSync(ffmpegDir)) {
        if (build !== keep) {
            fs.rmSync(path.join(ffmpegDir, build), {
                recursive: true,
                force: true,
            })
        }
    }
    if (!fs.existsSync(path.join(ffmpegDir, keep))) {
        throw new Error(`Web book module: no ffmpeg for ${keep}`)
    }
    console.log(`Web book module: kept ffmpeg ${keep}`)
}

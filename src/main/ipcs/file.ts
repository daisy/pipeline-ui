import { ipcMain } from 'electron'
import { IPC } from 'shared/constants'
import { mkdir, writeFile } from 'fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'path'
import { fileURLToPath } from 'url'
import { existsSync, mkdirSync } from 'fs'
import { error } from 'electron-log'
import { unzip, Unzipped } from 'fflate'

export async function saveFile(buffer: ArrayBuffer, pathFileURL: string) {
    const systemPath = fileURLToPath(pathFileURL)
    console.log('saving to ', systemPath)
    if (!existsSync(dirname(systemPath))) {
        mkdirSync(dirname(systemPath), { recursive: true })
    }
    // @ts-ignore
    return writeFile(systemPath, Buffer.from(buffer))
        .catch((e) => {
            error('An error occured writing file ', pathFileURL, ' : ', e)
            return [] as Array<string>
        })
        .then((v) => [systemPath])
}

const unzipAsync = (data: Uint8Array) =>
    new Promise<Unzipped>((ok, fail) =>
        unzip(data, (err, files) => (err ? fail(err) : ok(files)))
    )

/**
 * Unzip a zip archive into a folder and return the paths of its files.
 * Entries that would land outside the folder are skipped. Zip symlinks are
 * written as plain files, so nothing can point outside the folder either.
 */
export async function unzipFile(buffer: ArrayBuffer, pathFileURL: string) {
    const systemPath = fileURLToPath(pathFileURL)
    console.log('unzipping to ', systemPath)
    try {
        await mkdir(systemPath, { recursive: true })
        const entries = await unzipAsync(new Uint8Array(buffer))
        const written: string[] = []
        for (const [name, data] of Object.entries(entries)) {
            const target = resolve(systemPath, name)
            const rel = relative(systemPath, target)
            if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
                error('Skipping zip entry outside the target folder:', name)
                continue
            }
            if (name.endsWith('/')) {
                await mkdir(target, { recursive: true })
                continue
            }
            await mkdir(dirname(target), { recursive: true })
            await writeFile(target, data)
            written.push(target)
        }
        return written
    } catch (err) {
        error(err)
        return [] as Array<string>
    }
}

export function registerFileIPC() {
    ipcMain.handle(
        IPC.FILE.SAVE,
        async (event, buffer: ArrayBuffer, pathFileURL: string) =>
            saveFile(buffer, pathFileURL)
    )

    ipcMain.handle(
        IPC.FILE.UNZIP,
        async (event, buffer: ArrayBuffer, pathFileURL: string) =>
            unzipFile(buffer, pathFileURL)
    )
}

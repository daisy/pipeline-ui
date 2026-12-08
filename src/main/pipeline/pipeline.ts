import { ChildProcessWithoutNullStreams, spawn } from 'child_process'
import { app, dialog } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { delimiter, relative, resolve } from 'path'
import { ENVIRONMENT } from 'shared/constants'
import {
    PipelineInstanceProperties,
    PipelineState,
    PipelineStatus,
    Webservice,
} from 'shared/types'

import { error, info } from 'electron-log'
import { store } from 'main/data/store'
import {
    selectPipeline,
    selectStatus,
    setStatus,
    useWebservice,
} from 'shared/data/slices/pipeline'
import { pathToFileURL } from 'url'
import { createServer } from 'node:net'
import { setTimeout } from 'timers/promises'
import { resolveUnpacked, walk } from '../utils'
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import fs from 'fs-extra'
import {
    selectAiEngineProperties,
    selectTtsConfig,
} from 'shared/data/slices/settings'
import * as portscanner from 'portscanner'

/**
 * What the web book module (epub3-to-webbook) needs to run its converter, if
 * this build has it (bin/modules/prebuild/webbook-module.js): Node, which is
 * this app's Electron run as Node, and the bundled ffmpeg.
 */
export function webbookEnvironment(
    pipelineHome: string
): { [name: string]: string } {
    const ffmpeg = resolve(
        pipelineHome,
        'webbook',
        'ffmpeg',
        `${process.platform}-${process.arch}`,
        process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
    )
    if (!existsSync(ffmpeg)) return {}
    return {
        WEBBOOK_NODE: process.execPath,
        ELECTRON_RUN_AS_NODE: '1',
        WEBBOOK_FFMPEG: ffmpeg,
    }
}

/**
 * Local DAISY Pipeline 2 management class
 */
export interface EngineController {
    props: PipelineInstanceProperties
    messages: Array<string>
    errors: Array<string>
    launch(): Promise<PipelineState>
    stop(appIsClosing?: boolean): Promise<void> | void
    registerMessagesListener(
        callerID: string,
        callback: (data: string) => void
    ): void
    removeMessageListener(callerID: string): void
    registerErrorsListener(
        callerID: string,
        callback: (data: string) => void
    ): void
    removeErrorsListener(callerID: string): void
}

export class PipelineInstance implements EngineController {
    props: PipelineInstanceProperties
    messages: Array<string>
    messagesListeners: Map<string, (data: string) => void> = new Map<
        string,
        (data: string) => void
    >()

    errors: Array<string>
    errorsListeners: Map<string, (data: string) => void> = new Map<
        string,
        (data: string) => void
    >()

    private instance?: ChildProcessWithoutNullStreams
    /**
     *
     * @param parameters
     */
    constructor(props?: PipelineInstanceProperties) {
        this.props = {
            pipelineHome:
                // Add `(props && props.pipelineType == 'system' && props.localPipelineHome) ||` if system wide pipeline control requested
                (!props || props.pipelineType == 'embedded') &&
                resolveUnpacked('resources', 'daisy-pipeline'),
            jrePath:
                // Add `(props && props.pipelineType == 'system' && props.jrePath) ||` if system wide pipeline control requested
                (!props || props.pipelineType == 'embedded') &&
                resolveUnpacked('resources', 'daisy-pipeline', 'jre'),
            // Note : [49152 ; 65535] is the range of dynamic port,  0 is reserved for error case
            webservice: (props &&
                props.webservice && { ...props.webservice }) ?? {
                host: '127.0.0.1', // Note : localhost resolve as ipv6 ':::' in nodejs, but we need ipv4 for the pipeline
                port: 0,
                path: '/ws',
            },
            appDataFolder:
                (props && props.appDataFolder) || app.getPath('userData'),
            logsFolder:
                (props && props.logsFolder) ||
                resolve(app.getPath('userData'), 'pipeline-logs'),
            onError: (props && props.onError) || error,
            onMessage: (props && props.onMessage) || info,
        }
        this.instance = null
        this.errors = []
        this.messages = []
        store.dispatch(setStatus(PipelineStatus.STOPPED))
    }

    /**
     * Change the webservice configuration (stop and restart the server if so)
     * @param webservice
     */
    updateWebservice(webservice: Webservice) {
        this.stop().then(() => {
            this.props.webservice = webservice
            this.launch()
        })
    }

    pushMessage(message: string) {
        this.messages.push(message)
        if (this.props.onMessage) {
            this.props.onMessage(message)
        }
        this.messagesListeners.forEach((callback) => {
            callback(message)
        })
    }
    pushError(message: string) {
        this.errors.push(message)
        if (this.props.onError) {
            this.props.onError(message)
        }
        this.errorsListeners.forEach((callback) => {
            callback(message)
        })
    }

    /**
     * Validating pipeline props after finding an opened port
     * @param port to be used to launch the pipeline
     */
    private validatedProps() {
        if (!this.props.webservice.port || this.props.webservice.port === 0) {
            throw new Pipeline2Error(
                'NO_PORT',
                'No valid port provided to launch the pipeline'
            )
        }
        if (this.props.jrePath === null || !existsSync(this.props.jrePath)) {
            throw new Pipeline2Error(
                'NO_JRE',
                'No jre found to launch the pipeline'
            )
        }

        if (
            this.props.pipelineHome === null ||
            !existsSync(this.props.jrePath)
        ) {
            throw new Pipeline2Error(
                'NO_PIPELINE',
                'No pipeline installation found'
            )
        }
    }
    /**
     * Launch a local instance of the pipeline using the current webservice settings
     */
    async launch(): Promise<PipelineState> {
        if (
            !this.instance ||
            selectStatus(store.getState()) == PipelineStatus.STOPPED
        ) {
            // FIXME: Prune any existing jobs data on the server
            if (existsSync(resolve(this.props.appDataFolder, 'jobs'))) {
                rmSync(resolve(this.props.appDataFolder, 'jobs'), {
                    recursive: true,
                    force: true,
                })
            }
            store.dispatch(setStatus(PipelineStatus.STARTING))
            // Search for port to launch the pipeline
            if (
                this.props.webservice.port &&
                this.props.webservice.port !== 0
            ) {
                const savedPort = this.props.webservice.port
                info(
                    'Port',
                    this.props.webservice.port,
                    'requested, check for availability'
                )
                try {
                    await getAvailablePort(
                        this.props.webservice.port,
                        this.props.webservice.port,
                        this.props.webservice.host
                    )
                        .then((port) => {
                            this.props = {
                                ...this.props,
                                webservice: {
                                    ...this.props.webservice,
                                    port,
                                },
                            }
                        })
                        .catch((err) => {
                            // propagate exception for now
                            throw err
                        })
                } catch (exception) {
                    this.pushError(exception)
                    // Reset to port 0 to auto scan
                    this.props = {
                        ...this.props,
                        webservice: {
                            ...this.props.webservice,
                            port: 0,
                        },
                    }
                }
                if (this.props.webservice.port === 0) {
                    dialog.showMessageBox(null, {
                        message: `Port ${savedPort} requested in settings is not available.

The program will seek and use an available port instead.

If you need the port ${savedPort} to be used, please check if
- another DAISY Pipeline 2 server is running on this port
- another program is running and is using this port
Then close the program using the port and restart this application.`,
                        title: 'Requested port is not available',
                        type: 'warning',
                    })
                }
            }
            // If no port or port 0 is provided
            if (
                !this.props.webservice.port ||
                this.props.webservice.port === 0
            ) {
                info('No valid port provided, searching for a valid port')
                try {
                    await getAvailablePort(
                        49152,
                        65535,
                        this.props.webservice.host
                    )
                        .then((port) => {
                            this.props = {
                                ...this.props,
                                webservice: {
                                    ...this.props.webservice,
                                    port,
                                },
                            }
                        })
                        .catch((err) => {
                            // propagate exception for now
                            throw err
                        })
                } catch (exception) {
                    this.pushError(exception)
                    // no port available, try to use the usual 8181
                    this.props = {
                        ...this.props,
                        webservice: {
                            ...this.props.webservice,
                            port: 8181,
                        },
                    }
                }
            }
            this.validatedProps()
            info(
                `Launching pipeline on ${this.props.webservice.host}:${this.props.webservice.port}`
            )
            // Update the cli config file with the new werbservice informations
            const cliConfigFile = resolve(
                this.props.pipelineHome,
                'cli',
                'config.yml'
            )
            try {
                if (existsSync(cliConfigFile)) {
                    let cliConfig = readFileSync(cliConfigFile, 'utf8')
                    cliConfig = cliConfig
                        .replace(
                            /host:.*\n/,
                            `host: ${
                                (this.props.webservice.ssl
                                    ? 'https://'
                                    : 'http://') + this.props.webservice.host
                            }\n`
                        )
                        .replace(
                            /port:.*\n/,
                            `port: ${this.props.webservice.port}\n`
                        )
                        .replace(
                            /ws_path:.*\n/,
                            `ws_path: ${
                                this.props.webservice.path.startsWith('/')
                                    ? this.props.webservice.path.slice(1)
                                    : this.props.webservice.path
                            }\n`
                        )
                    fs.writeFileSync(cliConfigFile, cliConfig)
                }
            } catch (error) {
                // Note : on macos, with the dp2 tool included in the app, the configuration cannot be updated
                // it raises a permission denied
                // for now i think i'll just keep it in its current state
                // as the next dp2 tool should check for the presence of the DAISY Pipeline application
                //console.log("Warning : could not update the embedded dp2 configuration for reuse", error)
            }
            let ClassFolders = [
                resolve(this.props.pipelineHome, 'system'),
                resolve(this.props.pipelineHome, 'modules'),
            ]
            let jarFiles = ClassFolders.reduce(
                (acc: Array<string>, path: string) => {
                    existsSync(path) &&
                        acc.push(
                            ...walk(path, (name) => {
                                return name.endsWith('.jar')
                            })
                        )
                    return acc
                },
                []
            )
            let relativeJarFiles = jarFiles.reduce(
                (acc: Array<string>, path: string) => {
                    let relativeDirPath = relative(
                        this.props.pipelineHome,
                        path
                    )
                    if (!acc.includes(relativeDirPath)) {
                        acc.push(relativeDirPath)
                    }
                    return acc
                },
                []
            )

            let JavaOptions = [
                '-server',
                '-Dcom.sun.management.jmxremote',
                '--add-opens=java.base/java.security=ALL-UNNAMED',
                '--add-opens=java.base/java.net=ALL-UNNAMED',
                '--add-opens=java.base/java.lang=ALL-UNNAMED',
                '--add-opens=java.base/java.util=ALL-UNNAMED',
                '--add-opens=java.naming/javax.naming.spi=ALL-UNNAMED',
                '--add-opens=java.rmi/sun.rmi.transport.tcp=ALL-UNNAMED',
                '--add-exports=java.base/sun.net.www.protocol.http=ALL-UNNAMED',
                '--add-exports=java.base/sun.net.www.protocol.https=ALL-UNNAMED',
                '--add-exports=java.base/sun.net.www.protocol.jar=ALL-UNNAMED',
                '--add-exports=jdk.xml.dom/org.w3c.dom.html=ALL-UNNAMED',
                '--add-exports=jdk.naming.rmi/com.sun.jndi.url.rmi=ALL-UNNAMED',
                ...(ENVIRONMENT.IS_DEV
                    ? [
                          '-Xdebug',
                          '-XX:+CreateMinidumpOnCrash',
                          existsSync(resolve(this.props.jrePath, 'release')) &&
                          readFileSync(
                              resolve(this.props.jrePath, 'release'),
                              'utf8'
                          ).includes('jdk.jdwp.agent')
                              ? '-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=5005'
                              : null,
                      ]
                    : []),
            ].filter((o) => o != null)

            const logbackLevelMap: Record<string, string> = {
                error: 'ERROR',
                warn: 'WARN',
                info: 'INFO',
                verbose: 'INFO',
                debug: 'DEBUG',
                silly: 'TRACE',
            }
            const effectiveLogLevel =
                store.getState().settings.logLevel ||
                (ENVIRONMENT.IS_DEV ? 'silly' : undefined)
            const logbackConfigPath = (() => {
                const sourcePath = resolve(
                    this.props.pipelineHome,
                    'etc',
                    'logback.xml'
                )
                const javaLevel = logbackLevelMap[effectiveLogLevel]
                if (!javaLevel) return pathToFileURL(sourcePath).href
                try {
                    const xml = readFileSync(sourcePath, 'utf8')
                    const doc = new DOMParser().parseFromString(xml, 'text/xml')
                    const root = doc.getElementsByTagName('root')[0]
                    if (root) root.setAttribute('level', javaLevel)
                    const destPath = resolve(
                        this.props.appDataFolder,
                        'logback.xml'
                    )
                    writeFileSync(
                        destPath,
                        new XMLSerializer().serializeToString(doc),
                        'utf8'
                    )
                    return pathToFileURL(destPath).href
                } catch (e) {
                    error('Failed to modify logback.xml', e)
                    return pathToFileURL(sourcePath).href
                }
            })()

            let SystemProps = [
                '-Dorg.daisy.pipeline.properties="' +
                    resolve(
                        this.props.pipelineHome,
                        'etc',
                        'pipeline.properties'
                    ) +
                    '"',
                // Logback configuration file
                '-Dlogback.configurationFile=' + logbackConfigPath,
                // XMLCalabash base configuration file
                // '-Dorg.daisy.pipeline.xproc.configuration="' +
                //     resolve(
                //         this.props.localPipelineHome,
                //         'etc',
                //         'config-calabash.xml'
                //     ).replaceAll('\\', '/') +
                //     '"',
                // Updater configuration
                // '-Dorg.daisy.pipeline.updater.bin="' +
                //     resolve(
                //         this.props.pipelineHome,
                //         'updater',
                //         'pipeline-updater'
                //     ).replaceAll('\\', '/') +
                //     '"',
                // '-Dorg.daisy.pipeline.updater.deployPath="' +
                //     this.props.pipelineHome.replaceAll('\\', '/') +
                //     '/"',
                '-Dorg.daisy.pipeline.updater.releaseDescriptor="' +
                    resolve(
                        this.props.pipelineHome,
                        'etc',
                        'releaseDescriptor.xml'
                    ).replaceAll('\\', '/') +
                    '"',
                // Workaround for encoding bugs on Windows
                '-Dfile.encoding=UTF8',
                // to make ${org.daisy.pipeline.data}, ${org.daisy.pipeline.logdir} and ${org.daisy.pipeline.mode}
                // available in config-logback.xml and felix.properties
                // note that config-logback.xml is the only place where ${org.daisy.pipeline.mode} is used
                '-Dorg.daisy.pipeline.data=' + this.props.appDataFolder + '',
                '-Dorg.daisy.pipeline.logdir=' + this.props.logsFolder + '',
                '-Dorg.daisy.pipeline.mode=webservice',
                '-Dorg.daisy.pipeline.ws.localfs=true',
                '-Dorg.daisy.pipeline.ws.authentication=false',
                '-Dorg.daisy.pipeline.ws.host=' + this.props.webservice.host,
                '-Dorg.daisy.pipeline.ws.cors=true',
                '-Dorg.daisy.pipeline.home=' + this.props.pipelineHome,
                '-Dorg.daisy.pipeline.tts.host.protection=false', // so we can send TTS engine properties
            ]
            const aiEngineProperties = BUILD_ENABLE_OCR
                ? selectAiEngineProperties(store.getState())
                : []
            // #238 : include the current tts config settings file at engine launch
            const ttsConfig = selectTtsConfig(store.getState())

            if (ttsConfig && aiEngineProperties) {
                let propertiesFromUserSettings = ttsConfig.ttsEngineProperties
                    .concat(aiEngineProperties)
                    .map((p) => `-D${p.key}=${p.value}`)
                SystemProps = SystemProps.concat(propertiesFromUserSettings)
            }
            if (
                ttsConfig &&
                ttsConfig.xmlFilepath &&
                ttsConfig.xmlFilepath.length > 0
            ) {
                SystemProps.push(
                    '-Dorg.daisy.pipeline.tts.config=' + ttsConfig.xmlFilepath
                )
            }
            if (this.props.webservice.path) {
                SystemProps.push(
                    '-Dorg.daisy.pipeline.ws.path=' + this.props.webservice.path
                )
            }
            if (this.props.webservice.port) {
                SystemProps.push(
                    '-Dorg.daisy.pipeline.ws.port=' + this.props.webservice.port
                )
            }
            if (
                !existsSync(this.props.appDataFolder) &&
                mkdirSync(this.props.appDataFolder, { recursive: true })
            ) {
                this.pushMessage(`${this.props.appDataFolder} created`)
            } else {
                this.pushMessage(
                    `Using existing ${this.props.appDataFolder} as pipeline data folder`
                )
            }

            if (
                !existsSync(this.props.logsFolder) &&
                mkdirSync(this.props.logsFolder, { recursive: true })
            ) {
                this.pushMessage(`${this.props.logsFolder} created`)
            } else {
                this.pushMessage(
                    `Using existing ${this.props.logsFolder} for pipeline logs`
                )
            }
            if (existsSync(resolve(app.getPath('temp'), 'dp2key.txt'))) {
                rmSync(resolve(app.getPath('temp'), 'dp2key.txt'))
            }
            // avoid using bat to control the runner ?
            // Spawn pipeline process
            let command = resolve(this.props.jrePath, 'bin', 'java')
            let args = [
                ...JavaOptions,
                ...SystemProps,
                '-classpath',
                `"${delimiter}${relativeJarFiles.join(delimiter)}${delimiter}"`,
                'org.daisy.pipeline.webservice.restlet.impl.PipelineWebService',
            ]
            this.pushMessage(
                `Launching the local pipeline with the following command :
${command} ${args.join(' ')}`
            )
            const webbookEnv = webbookEnvironment(this.props.pipelineHome)
            if (Object.keys(webbookEnv).length > 0) {
                this.pushMessage(
                    `Web book module: Node ${webbookEnv.WEBBOOK_NODE}, ffmpeg ${webbookEnv.WEBBOOK_FFMPEG}`
                )
            }
            this.instance = spawn(command, args, {
                cwd: this.props.pipelineHome,
                env: { ...process.env, ...webbookEnv },
            })
            // NP Replace stdout analysis by webservice monitoring
            this.instance.stdout.on('data', (data) => {
                // Removing logging on nodejs side,
                // as logging is already done in the pipeline side
                //
                // we might read the pipeline logs
                // or check in the API if there is some logs entry point
                //this.pushMessage(`${data.toString()}`)
            })
            this.instance.stderr.on('data', (data) => {
                // keep error logging in case of error raised by the pipeline instance
                // NP : problem found on the pipeline, the webservice messages are also outputed to the err stream
                //this.pushError(`${data.toString()}`)
            })
            this.instance.on('exit', (code, signal) => {
                let message = `Pipeline exiting with code ${code} and signal ${signal}`
                store.dispatch(setStatus(PipelineStatus.STOPPED))
                this.pushMessage(message)
                if (
                    code == 0 &&
                    existsSync(resolve(this.props.appDataFolder, 'jobs'))
                ) {
                    rmSync(resolve(this.props.appDataFolder, 'jobs'), {
                        recursive: true,
                        force: true,
                    })
                }
            })
            this.instance.on('close', (code: number, args: any[]) => {
                let message = `Pipeline closing with code: ${code} args: ${args}`
                store.dispatch(setStatus(PipelineStatus.STOPPED))
                this.pushMessage(message)
                if (existsSync(resolve(this.props.appDataFolder, 'jobs'))) {
                    rmSync(resolve(this.props.appDataFolder, 'jobs'), {
                        recursive: true,
                        force: true,
                    })
                }
            })
            store.dispatch(useWebservice(this.props.webservice))
        }
        return selectPipeline(store.getState())
    }

    /**
     * Stopping the pipeline
     */
    async stop(appIsClosing = false) {
        if (appIsClosing) {
            this.messagesListeners.clear()
            this.errorsListeners.clear()
        }
        if (this.instance) {
            info('closing pipeline')
            if (!this.instance.kill()) {
                this.instance.kill('SIGKILL')
            }
            store.dispatch(setStatus(PipelineStatus.STOPPED))
            if (existsSync(resolve(this.props.appDataFolder, 'jobs'))) {
                rmSync(resolve(this.props.appDataFolder, 'jobs'), {
                    recursive: true,
                    force: true,
                })
            }
            return
        }
    }

    /**
     * Add a listener on the messages stack
     * @param callerID the id of the element that register the listener
     * @param callback the function to run when a new message is added on the stack
     */
    registerMessagesListener(
        callerID: string,
        callback: (data: string) => void
    ) {
        this.messagesListeners.set(callerID, callback)
    }

    /**
     * Remove a listener on the messages stack
     * @param callerID the id of the caller which had registered the listener
     */
    removeMessageListener(callerID: string) {
        this.messagesListeners.delete(callerID)
    }

    /**
     * Add a listener on the error messages stack
     * @param callerID the id of the element that register the listener
     * @param callback the function to run when a new error message is added on the stack
     */
    registerErrorsListener(callerID: string, callback: (data: string) => void) {
        this.errorsListeners.set(callerID, callback)
    }

    /**
     * Remove a listener on the error messages stack
     * @param callerID the id of the caller which had registered the listener
     */
    removeErrorsListener(callerID: string) {
        this.errorsListeners.delete(callerID)
    }
}

/**
 *
 */
export class Pipeline2Error extends Error {
    name: string

    constructor(name: string, message?: string, options?: ErrorOptions) {
        super(message, options)
        this.name = name
    }
}

/**
 * seek and return an opened port, or return 0 if none is available
 *
 * @param startPort
 * @param endPort
 * @param host optional hostname or ip adress (default to 127.0.0.1)
 * @returns a port number, or 0 if no port is available
 */
async function getAvailablePort(
    startPort: number,
    endPort: number,
    host: string = '127.0.0.1'
) {
    try {
        let availablePort = await portscanner.findAPortNotInUse(
            startPort,
            endPort,
            host
        )
        return availablePort
    } catch (err) {
        info(
            `Not able to find an available port. Tried ${startPort} to ${endPort} on host ${host}`
        )
        info(err)
    }
}

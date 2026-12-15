import {
    aliveXmlToJson,
    datatypesXmlToJson,
    datatypeXmlToJson,
    jobRequestToXml,
    jobsXmlToJson,
    jobXmlToJson,
    scriptsXmlToJson,
    scriptXmlToJson,
    voicesToJson,
    ttsConfigToXml,
} from 'shared/parser/pipelineXmlConverter'
import type { JobRequestToXmlOptions } from 'shared/parser/pipelineXmlConverter'
import {
    Datatype,
    baseurl,
    Job,
    ResultFile,
    Script,
    Webservice,
    NamedResult,
    TtsConfig,
    EngineProperty,
    PropertyScope,
} from 'shared/types'

/** Whether a script comes from /ocr/scripts */
export const isOcrScriptHref = (href?: string) =>
    href?.includes('/ocr/scripts/') ?? false

const propertiesPath = (scope: PropertyScope) =>
    scope === 'client' ? '/properties' : '/admin/properties'

import { jobResponseXmlToJson } from 'shared/parser/pipelineXmlConverter/jobResponseToJson'
import { propertiesXmlToJson } from 'shared/parser/pipelineXmlConverter/propertiesXmlToJson'
import {
    propertyToXml,
    ttsConfigPropertyToXml,
} from 'shared/parser/pipelineXmlConverter/propertyToXml'
import { ttsEnginesToJson } from 'shared/parser/pipelineXmlConverter/ttsEnginesToJson'
import { ocrServicesToJson } from 'shared/parser/pipelineXmlConverter/ocrServicesToJson'
import { parametersXmlToJson } from 'shared/parser/pipelineXmlConverter/parametersXmlToJson'
import { jobToStylesheetParametersXml } from 'shared/parser/pipelineXmlConverter/jobToStylesheetParametersXml'

//import fetch, { Response, RequestInit } from 'node-fetch'
//import { info, error } from 'electron-log'

interface Response {
    text: () => Promise<string>
    blob: () => Promise<{
        arrayBuffer: () => Promise<ArrayBuffer>
    }>
    headers?: {
        get: (name: string) => string | null
    }
    status?: number
    statusText?: string
}

interface RequestInit {
    method?: string
    body?: {}
    headers?: {}
    signals?: AbortSignal
}

type LaunchJobOptions = {
    body?: RequestInit['body']
    headers?: RequestInit['headers']
    jobRequestToXmlOptions?: JobRequestToXmlOptions
}
/**
 * PipelineAPI class to fetch data from the webserver.
 *
 * A fetch function is passed in constructor to allow the use in both
 * view and application side
 */
export class PipelineAPI {
    fetchFunc: (url: string, options?: RequestInit) => Promise<Response>
    info: (message?: any, ...optionalParams: any[]) => void
    // Cache to avoid multiple fetches on the same url
    fetchCache: Map<string, { count: number; request: Promise<any> }> =
        new Map()

    constructor(fetchFunc, info?) {
        this.fetchFunc = fetchFunc
        this.info = info ?? console.info
    }
    /**
     * Create a fetch function on the pipeline webservice
     * for which the resulting pipeline xml is parsed and converted to a js object
     * @type {T} return type of the parser
     * @param webserviceUrlBuilder method to build a url,
     * optionnaly using  a webservice (like ``(ws) => `${baseurl(ws)}/scripts` ``)
     * @param parser method to convert pipeline xml to an object object
     * @param options options to be passed to the fetch call
     * (like `{method:'POST', body:whateveryoulike}`)
     * @returns a customized fetch function from the webservice
     * `` (ws:Webservice) => Promise<T> ``
     */
    createPipelineFetchFunction<T>(
        webserviceUrlBuilder: (ws: Webservice) => string,
        parser: (text: string) => T,
        options?: RequestInit
    ): (ws?: Webservice) => Promise<T> {
        return (ws?: Webservice) => {
            const url = webserviceUrlBuilder(ws)
            const fetcher = (launch = 1) => {
                this.info(
                    `createPipelineFetchFunction - Fetching ${launch}`,
                    url,
                    JSON.stringify(options) ?? ''
                )
                this.fetchCache.set(url, {
                    count: launch,
                    request: this.fetchFunc(url, {
                        ...options,
                        signals: options?.signals ?? AbortSignal.timeout(5000),
                    })
                        .then((response: Response) => {
                            this.info(
                                `createPipelineFetchFunction - Response ${launch} to request`,
                                url,
                                JSON.stringify(options) ?? ''
                            )
                            // Try to delete the cache if the fetch is successful
                            this.fetchCache.delete(url)
                            return response.text()
                        })
                        .then((text: string) => parser(text))
                        .catch((e) => {
                            this.info(
                                `createPipelineFetchFunction - Error ${launch}`,
                                url
                            )
                            this.fetchCache.delete(url)
                            throw e
                        }),
                })
                return this.fetchCache.get(url).request
            }
            if (this.fetchCache.has(url)) {
                this.info(
                    'createPipelineFetchFunction - Requesting refetch on URL',
                    url,
                    JSON.stringify(options)
                )
                const lastCache = this.fetchCache.get(url)
                // concatenate a new fetch to the existing promise
                return lastCache.request.then(() =>
                    fetcher(lastCache.count + 1)
                )
            } else {
                // Launching the first fetch
                return fetcher()
            }
        }
    }

    /**
     * Create a simple request on the pipeline webservice
     * @param webserviceUrlBuilder method to build a url, optionnaly using  a webservice (like ``(ws) => `${baseurl(ws)}/scripts` ``)
     * @param options options to be passed to the fetch call (like `{method:'POST', body:whateveryoulike}`)
     * @returns a customized fetch function from the webservice `` (ws:Webservice) => Promise<Awaited<T>> ``
     */
    createPipelineRequestFunction(
        webserviceUrlBuilder: (ws: Webservice) => string,
        options?: RequestInit
    ) {
        return (ws?: Webservice) => {
            this.info('request', options?.method ?? '', webserviceUrlBuilder(ws))
            return this.fetchFunc(webserviceUrlBuilder(ws), options)
        }
    }

    fetchScriptDetails(s: Script) {
        return this.createPipelineFetchFunction(
            () => s.href,
            (text) => scriptXmlToJson(text)
        )
    }
    fetchScripts() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/scripts`,
            (text) => scriptsXmlToJson(text)
        )
    }
    /**
     * The OCR scripts (pdf-to-word-*), which the engine lists apart from the
     * others, on /ocr/scripts. It leaves out the services that are disabled
     * (`org.daisy.pipeline.ocr.<service>.enabled`) for this client.
     */
    fetchOcrScripts() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/ocr/scripts`,
            (text) => scriptsXmlToJson(text)
        )
    }
    /**
     * /scripts plus, in builds with OCR, /ocr/scripts. An engine without
     * /ocr/scripts just has no OCR scripts.
     */
    fetchAllScripts() {
        const fetchScripts = this.fetchScripts()
        const fetchOcrScripts = this.fetchOcrScripts()
        return async (ws?: Webservice): Promise<Array<Script>> => {
            const scripts = await fetchScripts(ws)
            if (!BUILD_ENABLE_OCR) return scripts
            const ocrScripts = await fetchOcrScripts(ws).catch((e) => {
                this.info('No OCR scripts', String(e))
                return [] as Array<Script>
            })
            return [...scripts, ...ocrScripts]
        }
    }
    fetchJobs() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/jobs`,
            (text) => jobsXmlToJson(text)
        )
    }
    fetchJobData(j: Job) {
        return this.createPipelineFetchFunction(
            () => j.jobData.href,
            (text) => {
                return jobXmlToJson(text)
            }
        )
    }
    fetchJobLog(j: Job) {
        return this.createPipelineFetchFunction(
            () => j.jobData.log,
            (text) => text
        )
    }
    launchJob(j: Job, launchJobOptions?: LaunchJobOptions) {
        // OCR jobs go to /ocr/jobs, which knows the OCR scripts
        const jobsPath = isOcrScriptHref(j.jobRequest?.scriptHref)
            ? 'ocr/jobs'
            : 'jobs'
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/${jobsPath}`,
            (text) => jobResponseXmlToJson(text),
            {
                method: 'POST',
                ...(launchJobOptions?.headers
                    ? { headers: launchJobOptions.headers }
                    : {}),
                body:
                    launchJobOptions?.body ??
                    jobRequestToXml(
                        {
                            ...j.jobRequest,
                            nicename:
                                j.jobRequest.nicename ||
                                j.jobData?.nicename ||
                                'Job',
                        },
                        launchJobOptions?.jobRequestToXmlOptions
                    ),
            }
        )
    }
    /**
     * Delete a job in the pipeline
     * @param j the job to delete
     * @returns the http response of the webserver. Expected codes are <br/>
     * - 204 on job removal
     * - 404 if the job does not exists (i.e. if it has already been removed)
     */
    deleteJob(j: Job) {
        return this.createPipelineRequestFunction(() => j.jobData.href, {
            method: 'DELETE',
        })
    }
    fetchResult(r: ResultFile | NamedResult): () => Promise<ArrayBuffer> {
        return () =>
            this.fetchFunc(r.href)
                .then((response) => response.blob())
                .then((blob) => blob.arrayBuffer())
    }
    fetchBinary(href: string) {
        return this.fetchFunc(href).then(async (response) => {
            if (response.status !== undefined && response.status >= 400) {
                throw new Error(
                    `Request failed with HTTP ${response.status} ${response.statusText ?? ''}`.trim()
                )
            }
            const blob = await response.blob()
            return {
                arrayBuffer: await blob.arrayBuffer(),
                contentType: response.headers?.get('content-type'),
            }
        })
    }
    fetchDatatypeDetails(d: Datatype) {
        return this.createPipelineFetchFunction(
            () => d.href,
            (text) => datatypeXmlToJson(d.href, d.id, text)
        )
    }
    fetchDatatypes() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/datatypes`,
            (text) => datatypesXmlToJson(text)
        )
    }
    // temp datatypes are identified by a UID and should be cached
    fetchTempDatatype(datatypeId) {
        let href = ''
        return this.createPipelineFetchFunction(
            (ws) => {
                href = `${baseurl(ws)}/datatypes/${datatypeId}`
                return href
            },
            (text) => {
                let json = datatypeXmlToJson(href, datatypeId, text)
                // cache json
                return json
            }
        )
    }
    fetchAlive() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/alive`,
            (text) => aliveXmlToJson(text)
        )
    }
    // With a query (e.g. lang and gender), the engine sorts the voices so
    // that the first one is the voice a job would use (#236)
    fetchTtsVoices(ttsConfig: TtsConfig, query?: Record<string, string>) {
        const search = query ? `?${new URLSearchParams(query)}` : ''
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/voices${search}`,
            (text) => voicesToJson(text),
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/xml',
                },
                body: ttsConfigToXml(ttsConfig),
            }
        )
    }
    // Engine properties. 'admin' is the global /admin/properties endpoint
    // (#178); 'client' is the per-client /properties endpoint (#315), whose
    // values only apply to this client's jobs.
    fetchProperties() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/admin/properties`,
            (text) => propertiesXmlToJson(text)
        )
    }
    requestProperties(scope: PropertyScope = 'admin') {
        return this.createPipelineRequestFunction(
            (ws) => `${baseurl(ws)}${propertiesPath(scope)}`
        )
    }
    setProperty(prop: EngineProperty, scope: PropertyScope = 'admin') {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}${propertiesPath(scope)}/${prop.name}`,
            (text) => null, //this.info('Property', prop.name, 'successfully set to', text),
            {
                method: 'PUT',
                body: propertyToXml(prop),
            }
        )
    }
    setTtsConfigProperty(ttsConfig: TtsConfig, scope: PropertyScope = 'admin') {
        return this.createPipelineFetchFunction(
            (ws) =>
                `${baseurl(ws)}${propertiesPath(scope)}/org.daisy.pipeline.tts.config`,
            (text) => null,
            {
                method: 'PUT',
                body: ttsConfigPropertyToXml(ttsConfig),
            }
        )
    }

    fetchTtsEnginesState() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/tts-engines`,
            (text) => ttsEnginesToJson(text)
        )
    }
    // OCR services status, e.g. whether the Mistral API key works
    // (https://github.com/daisy/pipeline-ui/issues/386).
    // Resolves to null if the engine doesn't have this endpoint.
    fetchOcrServicesState() {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/ocr/services`,
            (text) => ocrServicesToJson(text)
        )
    }
    // New /stylesheet-parameters endpoint : https://github.com/daisy/pipeline-ui/issues/198
    // and https://github.com/daisy/pipeline/issues/750
    /**
     * Fetch new script options from a braille targeted job with
     * inputs, stylesheet, page-width and page-height parameters set
     * @param j the braille job
     * @returns the script options to use for the job
     */
    fetchStylesheetParameters(j: Job) {
        return this.createPipelineFetchFunction(
            (ws) => `${baseurl(ws)}/stylesheet-parameters`,
            (text) => parametersXmlToJson(text),
            {
                method: 'POST',
                body: jobToStylesheetParametersXml(j),
            }
        )
    }
}

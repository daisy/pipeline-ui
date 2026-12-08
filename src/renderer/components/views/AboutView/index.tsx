import { useEffect, useState } from 'react'
import { useWindowStore } from 'renderer/store'
import { externalLinkClick } from 'renderer/utils'
import { PipelineStatus } from 'shared/types'
import { Copy } from '../../Widgets/SvgIcons'
import pipelineLogo from './logo_64x64.png'
import packageJson from '../../../../../package.json'
import { UpdateState } from 'shared/types'
import {
    startInstall,
    cancelInstall,
    checkForUpdate,
    openLastReleasePage,
} from 'shared/data/slices/update'

const { App } = window

const UpdateButton = (update: UpdateState) => {
    if (update.downloadProgress) {
        return (
            <>
                <progress
                    id="update-download-progress"
                    max="100"
                    value={update.downloadProgress.percent}
                >
                    {update.downloadProgress.percent}%
                </progress>
                {update.downloadProgress.percent < 100 && (
                    <button
                        type="button"
                        id="cancel-download"
                        title="Cancel download"
                        onClick={() => {
                            App.store.dispatch(cancelInstall())
                        }}
                    >
                        Cancel
                    </button>
                )}
            </>
        )
    } else if (update.updateAvailable) {
        return (
            <button
                type="button"
                id="start-install"
                title={`Update to ${update.updateAvailable.version}`}
                onClick={() => {
                    App.store.dispatch(startInstall(true))
                }}
            >
                Update to {update.updateAvailable.version}
            </button>
        )
    } else if (update.manualUpdateAvailable === true) {
        return (
            <button
                type="button"
                id="open-release-page"
                title={`Open the release page`}
                onClick={() => {
                    App.store.dispatch(openLastReleasePage())
                }}
            >
                Open the new release page
            </button>
        )
    } else {
        return (
            <button
                type="button"
                id="check-update"
                title="Check for updates"
                onClick={() => {
                    App.store.dispatch(checkForUpdate(true))
                }}
            >
                Check for updates
            </button>
        )
    }
}

export function AboutView({ title }) {
    const { App } = window

    const { pipeline, update, settings } = useWindowStore()
    let version = BUILD_VERSION ?? packageJson.version
    let buildDetails = BUILD_DETAILS
    let versionLabel = BUILD_VERSION ? 'Release' : 'App version'
    let engineVersion = pipeline.alive?.version
    const buildOptionDetails = [
        settings.logLevel && settings.logLevel !== 'info'
            ? `log level: ${settings.logLevel}`
            : null,
        BUILD_ENABLE_OCR ? 'with OCR support (dev only)' : null,
        BUILD_ENABLE_EXTERNAL_ENGINE
            ? 'with external engine support'
            : null,
    ].filter(Boolean)
    document.title = title
    let closeAboutBox = () => {
        window.close()
    }

    let handleKeyPress = (e) => {
        // esc to close the about box
        if (e.keyCode == 27) {
            e.preventDefault()
            closeAboutBox()
        }
    }

    let engineStatus = pipelineEngineStatus()

    const [copied, setCopied] = useState(false)

    let copyToClipboard = (e) => {
        let info = [
            `${versionLabel}: ${version}`,
            buildDetails ? `Build details: ${buildDetails}` : null,
            buildOptionDetails.length > 0
                ? `Build options: ${buildOptionDetails.join(', ')}`
                : null,
            `Engine version: ${engineVersion}`,
            `Engine is ${engineStatus.status}${
                engineStatus.status == PipelineStatus.RUNNING
                    ? ` on ${engineStatus.address}`
                    : ''
            }`,
        ]
            .filter(Boolean)
            .join('\n')
        App.copyToClipboard(info)
        setCopied(true)
    }

    useEffect(() => {
        if (!copied) return
        let timer = setTimeout(() => setCopied(false), 2000)
        return () => clearTimeout(timer)
    }, [copied])

    useEffect(() => {
        App.store.dispatch(checkForUpdate())
    }, [])

    useEffect(() => {
        document.addEventListener('keydown', (e) => {
            handleKeyPress(e)
        })
    }, [handleKeyPress])

    return (
        <main className="about">
            <div className="heading">
                <img src={pipelineLogo} alt="DAISY Pipeline logo" />
                <h1>{title}</h1>
            </div>
            <a
                href="https://daisy.org/pipeline"
                onClick={(e) => externalLinkClick(e, App)}
            >
                Visit the DAISY Pipeline homepage
            </a>
            <p className="versions">
                <ul>
                    <li>
                        {versionLabel}: {version}
                        {(buildDetails || buildOptionDetails.length > 0) && (
                            <span className="build-info">
                                {buildDetails && (
                                    <small>
                                        <em>{buildDetails}</em>
                                    </small>
                                )}
                                {buildOptionDetails.length > 0 && (
                                    <small>
                                        <em>
                                            {buildOptionDetails.join(' · ')}
                                        </em>
                                    </small>
                                )}
                            </span>
                        )}
                    </li>
                    <li>Engine version: {engineVersion}</li>
                    <li>
                        Engine is{'  '}
                        <span>
                            {engineStatus.status == PipelineStatus.RUNNING ? (
                                <>
                                    <b>{engineStatus.status}</b> on{' '}
                                    <code>{engineStatus.address}</code>
                                </>
                            ) : (
                                <>{engineStatus.status}</>
                            )}
                        </span>
                    </li>
                </ul>
                <span className="copy-wrapper">
                    <button
                        type="button"
                        className="copy invisible"
                        title="Copy information to clipboard"
                        aria-label="Copy information to clipboard"
                        onClick={(e) => copyToClipboard(e)}
                    >
                        <Copy width="30" height="30" />
                    </button>
                    {copied && (
                        <small className="copied-message" aria-live="polite">
                            Copied!
                        </small>
                    )}
                </span>
            </p>
            <div className="actions">
                {update.updateMessage && (
                    <p className="updateMessage">
                        <label
                            {...(update.downloadProgress
                                ? { htmlFor: 'update-download-progress' }
                                : {})}
                        >
                            {update.updateMessage}
                        </label>
                    </p>
                )}
                <div>
                    {UpdateButton(update)}
                    <button type="button" onClick={(e) => closeAboutBox()}>
                        Close
                    </button>
                </div>
            </div>
        </main>
    )
}

function pipelineEngineStatus() {
    const { pipeline } = useWindowStore()
    let address = pipeline.webservice
        ? `${pipeline.webservice.host}:${pipeline.webservice.port}${pipeline.webservice.path}`
        : ``
    return { status: pipeline.status, address }
}

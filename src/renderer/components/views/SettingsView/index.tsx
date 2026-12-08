import React, { useEffect, useState } from 'react'
import { useWindowStore } from 'renderer/store'
import { canSetProperties } from 'shared/data/slices/pipeline'
import {
    ApplicationSettings,
    DefaultVoiceTableThreshold,
    PipelineStatus,
} from 'shared/types'
import {
    save,
    setTtsConfig,
    setVoiceTableThreshold,
} from 'shared/data/slices/settings'
//@ts-ignore
import { TTSEngines, cloudEngineIds } from './TTSEngines'
//@ts-ignore
import { TTSEngineSettings } from './TTSEngineSettings'
//@ts-ignore
import { TTSEnginesOverview } from './TTSEnginesOverview'
//@ts-ignore
import { MoreTTSOptions } from './MoreTTSOptions'
import { EngineScopeNote } from './EngineScopeNote'
//@ts-ignore
import { BrowseVoices } from './BrowseVoices'
//@ts-ignore
import { PreferredVoices } from './PreferredVoices'
import { PreferredVoicesLanguage } from './PreferredVoicesLanguage'
import { languageName, preferredLanguages } from './preferredVoiceUtils'
import { ID } from 'renderer/utils'
//@ts-ignore
import { General } from './General'
//@ts-ignore
import { Appearance } from './Appearance'
//@ts-ignore
import { AiEngines } from './AiEngines'

import packageJson from '../../../../../package.json'
import { EngineStatusIcon } from 'renderer/components/Widgets/SvgIcons'
// @ts-ignore
import { Engine } from './Engine'

const { App } = window

import {
    SettingsMenuItem,
    SettingsMenuItems,
    preferredVoicesSection,
    ttsEngineFallbackNames,
    ttsEngineSection,
} from './types'
export { SettingsMenuItem, SettingsMenuItems, ttsEngineSection }
type VoiceFilter = { id: string; value: string }

type SettingsViewProps = {
    selectedItem?: SettingsMenuItem
    // TTS engine key, when selectedItem is SettingsMenuItem.TTSEngine
    engineId?: string
    // language family, when selectedItem is SettingsMenuItem.TTSPreferredVoices
    voiceLang?: string
    title?: string
}

export function SettingsView(
    props: SettingsViewProps = {
        selectedItem: SettingsMenuItem.General,
        title: 'Settings',
    }
) {
    // Current registered settings
    const { settings, pipeline } = useWindowStore()

    // Copy settings in new settings for update
    // (without affecting the rest of the app)
    const [newSettings, setNewSettings] = useState<ApplicationSettings>({
        ...settings,
        onClosingMainWindow: settings.onClosingMainWindow ?? 'ask', // defaults to ask in form
        ttsConfig: {
            ...settings.ttsConfig,
        },
    })

    document.title = props.title

    useEffect(() => {
        let newTtsConfig = {
            preferredVoices: [...settings.ttsConfig.preferredVoices],
            defaultVoices: [...settings.ttsConfig.defaultVoices],
            ttsEngineProperties: [...settings.ttsConfig.ttsEngineProperties],
            xmlFilepath: newSettings.ttsConfig.xmlFilepath,
            ttsEnginesConnected: { ...settings.ttsConfig.ttsEnginesConnected },
        }

        // Reload settings from store if it has changed
        setNewSettings({
            ...settings,
            onClosingMainWindow: settings.onClosingMainWindow ?? 'ask', // defaults to ask in form
            ttsConfig: {
                ...newTtsConfig,
            },
        })
    }, [settings, settings.ttsConfig])

    // NP 2025 06 10 : replaced by hash router
    // const [selectedSection, setSelectedSection] = useState(
    //     SelectedMenuItem.General
    // )
    const requestedSection = props.selectedItem ?? SettingsMenuItem.General
    // On an external engine, settings are disabled only when the client can
    // set no engine property at all (old engine and not an admin)
    const canSetEngineProperties = canSetProperties(
        settings.engineMode,
        pipeline.clientCapability
    )
    let selectedSection: string = requestedSection
    if (
        !BUILD_ENABLE_EXTERNAL_ENGINE &&
        requestedSection === SettingsMenuItem.Engine
    ) {
        selectedSection = SettingsMenuItem.General
    } else if (requestedSection === SettingsMenuItem.ExternalServices) {
        // legacy route (e.g. the 'external-services' command line option)
        selectedSection = SettingsMenuItem.TTSEngines
    } else if (requestedSection === SettingsMenuItem.TTSEngine) {
        selectedSection = props.engineId
            ? ttsEngineSection(props.engineId)
            : SettingsMenuItem.TTSEngines
    } else if (
        requestedSection === SettingsMenuItem.TTSPreferredVoices &&
        props.voiceLang
    ) {
        selectedSection = preferredVoicesSection(props.voiceLang)
    }
    const adminSettingsDisabled = !canSetEngineProperties
    const setSelectedSection = (section: string) => {
        // see the routes/index.tsx for the corresponding hash router
        window.location.hash = '#/settings' + section
    }

    const [voiceFilters, setVoiceFilters] = useState([])

    const savedVoice = ({ engine, name, lang, gender, dialect = undefined }) =>
        dialect
            ? { engine, name, lang, gender, dialect }
            : { engine, name, lang, gender }

    const onTtsVoicesPreferenceChange = (voices) => {
        const newConfig = {
            preferredVoices: voices.map(savedVoice),
            defaultVoices: [...settings.ttsConfig.defaultVoices],
            ttsEngineProperties: [...settings.ttsConfig.ttsEngineProperties],
            xmlFilepath: newSettings.ttsConfig.xmlFilepath,
            ttsEnginesConnected: { ...settings.ttsConfig.ttsEnginesConnected },
        }
        App.store.dispatch(setTtsConfig(newConfig))
        App.store.dispatch(save())
    }
    const onTtsVoicesDefaultsChange = (voices) => {
        // make sure the default voices are also preferred voices
        let tmpVoices = [...voices]
        tmpVoices = tmpVoices.filter((vx) =>
            settings.ttsConfig.preferredVoices.find(
                (v) => v.engine === vx.engine && v.name === vx.name
            )
        )

        const newConfig = {
            preferredVoices: settings.ttsConfig.preferredVoices.map(savedVoice),
            defaultVoices: tmpVoices.map(savedVoice),
            ttsEngineProperties: [...settings.ttsConfig.ttsEngineProperties],
            xmlFilepath: newSettings.ttsConfig.xmlFilepath,
            ttsEnginesConnected: { ...settings.ttsConfig.ttsEnginesConnected },
        }
        App.store.dispatch(setTtsConfig(newConfig))
        App.store.dispatch(save())
    }
    const onTtsVoicesPreferredAndDefaultChange = (
        preferredVoices,
        defaultVoices
    ) => {
        // make sure the default voices are also preferred voices
        let tmpVoices = [...defaultVoices]
        tmpVoices = tmpVoices.filter((vx) =>
            settings.ttsConfig.preferredVoices.find(
                (v) => v.engine === vx.engine && v.name === vx.name
            )
        )
        const newConfig = {
            preferredVoices: preferredVoices.map(savedVoice),
            defaultVoices: tmpVoices.map(savedVoice),
            ttsEngineProperties: [...settings.ttsConfig.ttsEngineProperties],
            xmlFilepath: newSettings.ttsConfig.xmlFilepath,
            ttsEnginesConnected: { ...settings.ttsConfig.ttsEnginesConnected },
        }
        App.store.dispatch(setTtsConfig(newConfig))
        App.store.dispatch(save())
    }
    const onTtsEnginePropertiesChange = (ttsEngineProperties) => {
        const newConfig = {
            preferredVoices: [...settings.ttsConfig.preferredVoices],
            defaultVoices: [...settings.ttsConfig.defaultVoices],
            ttsEngineProperties: [...ttsEngineProperties],
            xmlFilepath: newSettings.ttsConfig.xmlFilepath,
            ttsEnginesConnected: { ...settings.ttsConfig.ttsEnginesConnected },
        }
        App.store.dispatch(setTtsConfig(newConfig))
        App.store.dispatch(save())
    }
    const onTtsEngineConnectedChange = (engineId, isConnected, engineProps) => {
        let ttsEnginesConnected = { ...settings.ttsConfig.ttsEnginesConnected }
        ttsEnginesConnected[engineId] = isConnected

        const dedupedProps = Object.values(
            Object.fromEntries(engineProps.map((p) => [p.key, p]))
        )
        const newConfig = {
            preferredVoices: [...settings.ttsConfig.preferredVoices],
            defaultVoices: [...settings.ttsConfig.defaultVoices],
            ttsEngineProperties: dedupedProps,
            xmlFilepath: newSettings.ttsConfig.xmlFilepath,
            ttsEnginesConnected: { ...ttsEnginesConnected },
        }
        App.store.dispatch(setTtsConfig(newConfig))
        App.store.dispatch(save())
    }
    const onTtsVoiceFiltersChange = (vf: VoiceFilter[]) => {
        setVoiceFilters(vf)
    }
    const onVoiceTableThresholdChange = (value: string | number) => {
        const threshold = Math.max(
            1,
            Number(value) || DefaultVoiceTableThreshold
        )
        App.store.dispatch(setVoiceTableThreshold(threshold))
        App.store.dispatch(save())
    }

    let address = pipeline.webservice
        ? `${pipeline.webservice.host}:${pipeline.webservice.port}${pipeline.webservice.path}`
        : ``
    let version = packageJson.version
    let engineVersion = pipeline.alive?.version
    let engineStatus = { status: pipeline.status, address }

    // All engines known to the pipeline engine, plus the cloud engines
    // (which can be configured even if the engine doesn't list them yet)
    const ttsEngineKeys = Array.from(
        new Set([
            ...cloudEngineIds.map((id) => id.split('.').slice(-1)[0]),
            ...Object.keys(pipeline.ttsEnginesStates ?? {}),
        ])
    ).sort((a, b) =>
        (pipeline.ttsEnginesStates?.[a]?.name ?? a).localeCompare(
            pipeline.ttsEnginesStates?.[b]?.name ?? b
        )
    )

    // Sidebar entries. Entries with children are shown as nested lists;
    // an entry without a section (e.g. "Text-to-speech") only groups others.
    type NavItem = {
        label: string
        // only in development builds (dev mode, debug builds, dev snapshots)
        devOnly?: boolean
        section?: string
        markup?: React.ReactNode
        children?: NavItem[]
    }
    let navItems: NavItem[] = [
        {
            label: 'General',
            section: SettingsMenuItem.General,
            markup: <General newSettings={newSettings} />,
        },
        {
            label: 'Appearance',
            section: SettingsMenuItem.Appearance,
            markup: <Appearance newSettings={newSettings} />,
        },
        ...(BUILD_ENABLE_EXTERNAL_ENGINE
            ? [
                  {
                      label: 'Engine',
                      section: SettingsMenuItem.Engine,
                      markup: <Engine newSettings={newSettings} />,
                  },
              ]
            : []),
        {
            label: 'Text-to-speech',
            children: [
                {
                    label: 'Engines',
                    section: SettingsMenuItem.TTSEngines,
                    markup: (
                        <TTSEnginesOverview
                            engineKeys={ttsEngineKeys}
                            onSelectSection={setSelectedSection}
                        />
                    ),
                    children: ttsEngineKeys.map((engineKey) => ({
                        label:
                            pipeline.ttsEnginesStates?.[engineKey]?.name ??
                            ttsEngineFallbackNames[engineKey] ??
                            engineKey,
                        section: ttsEngineSection(engineKey),
                        markup: (
                            <TTSEngineSettings
                                key={engineKey}
                                engineKey={engineKey}
                                ttsEngineProperties={
                                    newSettings.ttsConfig.ttsEngineProperties
                                }
                                ttsEnginesConnected={
                                    newSettings.ttsConfig.ttsEnginesConnected
                                }
                                disabled={adminSettingsDisabled}
                                onChangeTtsEngineProperties={
                                    onTtsEnginePropertiesChange
                                }
                                onChangeTtsEngineConnected={
                                    onTtsEngineConnectedChange
                                }
                            />
                        ),
                    })),
                },
                {
                    label: 'Options',
                    section: SettingsMenuItem.TTSMoreOptions,
                    markup: (
                        <MoreTTSOptions
                            ttsEngineProperties={
                                newSettings.ttsConfig.ttsEngineProperties
                            }
                            ttsEnginesStates={pipeline.ttsEnginesStates}
                            disabled={adminSettingsDisabled}
                            onChangeTtsEngineProperties={
                                onTtsEnginePropertiesChange
                            }
                        />
                    ),
                },
                {
                    label: 'Browse Voices',
                    section: SettingsMenuItem.TTSBrowseVoices,
                    markup: pipeline.ttsVoices ? (
                        <BrowseVoices
                            availableVoices={pipeline.ttsVoices}
                            userPreferredVoices={
                                newSettings.ttsConfig.preferredVoices
                            }
                            onChangePreferredVoices={
                                onTtsVoicesPreferenceChange
                            }
                            ttsEnginesStates={pipeline.ttsEnginesStates}
                            onChangeVoiceFilters={onTtsVoiceFiltersChange}
                            voiceFilters={voiceFilters}
                            voiceTableThreshold={
                                newSettings.voiceTableThreshold
                            }
                            onChangeVoiceTableThreshold={
                                onVoiceTableThresholdChange
                            }
                        />
                    ) : pipeline.status === PipelineStatus.RUNNING ? (
                        <p>Loading voices...</p>
                    ) : (
                        <p>
                            {settings.engineMode === 'external'
                                ? 'Voices are not available because the external engine can’t be reached. Check the server address in Engine settings, or switch to the built-in engine.'
                                : 'Voices are not available because the engine is not running.'}
                        </p>
                    ),
                },
                {
                    label: 'Preferred Voices',
                    section: SettingsMenuItem.TTSPreferredVoices,
                    markup: (
                        <PreferredVoices
                            userPreferredVoices={
                                newSettings.ttsConfig.preferredVoices
                            }
                            userDefaultVoices={
                                newSettings.ttsConfig.defaultVoices
                            }
                            onSelectSection={setSelectedSection}
                        />
                    ),
                    // one page per language family with preferred voices
                    children: preferredLanguages(
                        newSettings.ttsConfig.preferredVoices
                    ).map((lang) => ({
                        label: languageName(lang),
                        section: preferredVoicesSection(lang),
                        markup: (
                            <PreferredVoicesLanguage
                                key={lang}
                                lang={lang}
                                userPreferredVoices={
                                    newSettings.ttsConfig.preferredVoices
                                }
                                userDefaultVoices={
                                    newSettings.ttsConfig.defaultVoices
                                }
                                ttsVoices={pipeline.ttsVoices}
                                ttsEnginesStates={pipeline.ttsEnginesStates}
                                onChangePreferredVoices={
                                    onTtsVoicesPreferenceChange
                                }
                                onChangeDefaultVoices={
                                    onTtsVoicesDefaultsChange
                                }
                                onChangePreferredAndDefaultVoices={
                                    onTtsVoicesPreferredAndDefaultChange
                                }
                                onSelectSection={setSelectedSection}
                            />
                        ),
                    })),
                },
            ],
        },
        ...(BUILD_ENABLE_OCR
            ? [
                  {
                      label: 'OCR',
                      section: SettingsMenuItem.OCR,
                      devOnly: true,
                      markup: (
                          <>
                              <h2>
                                  OCR <DevOnlyTag />
                              </h2>
                              <p className="info dev-only-note">
                                  OCR is only in development builds for now.
                              </p>
                              <EngineScopeNote />
                              <AiEngines disabled={adminSettingsDisabled} />
                          </>
                      ),
                  },
              ]
            : []),
    ]

    // Pages in sidebar order (for lookup and keyboard navigation)
    const pages: NavItem[] = []
    const collectPages = (items: NavItem[]) =>
        items.forEach((item) => {
            if (item.section) pages.push(item)
            if (item.children) collectPages(item.children)
        })
    collectPages(navItems)

    // Fall back to the overview for an engine or a language that doesn't
    // exist (anymore)
    const selectedItem =
        pages.find((item) => item.section == selectedSection) ??
        pages.find((item) =>
            selectedSection.startsWith(SettingsMenuItem.TTSPreferredVoices)
                ? item.section == SettingsMenuItem.TTSPreferredVoices
                : item.section == SettingsMenuItem.TTSEngines
        )
    const navId = (item: NavItem) => `${ID(pages.indexOf(item))}-nav`
    const panelId = 'settings-panel'

    // Groups in the sidebar can be collapsed (keyed by label)
    const [collapsed, setCollapsed] = useState<string[]>([])
    const toggleGroup = (label: string) =>
        setCollapsed((c) =>
            c.includes(label) ? c.filter((l) => l != label) : [...c, label]
        )
    // Groups containing the current page
    const ancestorsOf = (
        target: NavItem,
        items: NavItem[] = navItems
    ): string[] | null => {
        for (const item of items) {
            if (item == target) return []
            if (item.children) {
                const path = ancestorsOf(target, item.children)
                if (path) return [item.label, ...path]
            }
        }
        return null
    }
    // Make sure the current page is visible when it changes
    useEffect(() => {
        const ancestors = ancestorsOf(selectedItem) ?? []
        setCollapsed((c) => c.filter((l) => !ancestors.includes(l)))
    }, [selectedSection])

    // Up/Down arrows move the focus between the sidebar entries
    let onNavKeyDown = (e: React.KeyboardEvent) => {
        if (e.key != 'ArrowDown' && e.key != 'ArrowUp') return
        const entries = Array.from(
            (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
                'a, button'
            )
        )
        const idx = entries.indexOf(document.activeElement as HTMLElement)
        const next =
            e.key == 'ArrowDown'
                ? entries[(idx + 1) % entries.length]
                : entries[(idx - 1 + entries.length) % entries.length]
        e.preventDefault()
        next?.focus()
    }

    const renderNavItems = (items: NavItem[], level: number, id?: string) => (
        <ul id={id} className={`settings-nav-level-${level}`}>
            {items.map((item, idx) => {
                const hasChildren = item.children?.length > 0
                const isExpanded = !collapsed.includes(item.label)
                const childListId = `${ID(level * 100 + idx)}-subnav`
                const toggle = hasChildren && (
                    <button
                        type="button"
                        className={`settings-nav-toggle${
                            item.section ? ' icon-only' : ''
                        }`}
                        aria-expanded={isExpanded}
                        aria-controls={childListId}
                        // a group without a page is labelled by its own text
                        aria-label={item.section ? item.label : undefined}
                        title={
                            item.section
                                ? `${isExpanded ? 'Collapse' : 'Expand'} ${
                                      item.label
                                  }`
                                : undefined
                        }
                        onClick={() => toggleGroup(item.label)}
                    >
                        <span aria-hidden="true" className="chevron">
                            {isExpanded ? '▾' : '▸'}
                        </span>
                        {!item.section && item.label}
                    </button>
                )
                return (
                    <li key={item.section ?? item.label + idx}>
                        <div className="settings-nav-entry">
                            {toggle}
                            {item.section && (
                                <a
                                    href={`#/settings${item.section}`}
                                    id={navId(item)}
                                    aria-current={
                                        selectedItem == item
                                            ? 'page'
                                            : undefined
                                    }
                                    onClick={(e) => {
                                        e.preventDefault()
                                        setSelectedSection(item.section)
                                        document
                                            .getElementById(panelId)
                                            ?.focus()
                                    }}
                                >
                                    {item.label}
                                    {item.devOnly && <DevOnlyTag />}
                                </a>
                            )}
                        </div>
                        {hasChildren &&
                            isExpanded &&
                            renderNavItems(
                                item.children,
                                level + 1,
                                childListId
                            )}
                    </li>
                )
            })}
        </ul>
    )

    return (
        <>
            <div className="sidebar">
                <nav
                    aria-label="Settings"
                    className="settings-nav"
                    onKeyDown={onNavKeyDown}
                >
                    {renderNavItems(navItems, 1)}
                </nav>
                <div className="status" role="status">
                    <EngineStatusIcon
                        status={engineStatus.status}
                        width="20"
                        height="20"
                    />
                    <span>
                        {engineStatus.status === PipelineStatus.ERROR ? (
                            <>
                                Engine has an <b>error</b>
                            </>
                        ) : (
                            <>
                                Engine is <b>{engineStatus.status}</b>
                            </>
                        )}
                    </span>
                </div>
            </div>
            <div
                id={panelId}
                role="region"
                aria-labelledby={navId(selectedItem)}
                tabIndex={0}
            >
                <form onSubmit={(e) => e.preventDefault()}>
                    <fieldset>{selectedItem.markup}</fieldset>
                    <div className="controls">
                        <button type="button" onClick={() => window.close()}>
                            Close
                        </button>
                    </div>
                </form>
            </div>
        </>
    )
}

/** Marks a feature that is only in development builds */
function DevOnlyTag() {
    return <span className="dev-only-tag">Dev only</span>
}

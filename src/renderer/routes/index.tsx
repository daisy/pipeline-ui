import { WindowRouter, Route } from './modules'
import { useParams } from 'react-router-dom'

import {
    MainScreen,
    AboutScreen,
    SettingsScreen,
    SettingsMenuItem,
} from 'renderer/screens'

function TtsEngineSettingsScreen() {
    const { engineId } = useParams()
    return (
        <SettingsScreen
            selectedItem={SettingsMenuItem.TTSEngine}
            engineId={engineId}
        />
    )
}

function PreferredVoicesLanguageScreen() {
    const { lang } = useParams()
    return (
        <SettingsScreen
            selectedItem={SettingsMenuItem.TTSPreferredVoices}
            voiceLang={lang}
        />
    )
}

export function AppRoutes() {
    return (
        <WindowRouter
            routes={{
                main: () => (
                    <>
                        <Route path="/" element={<MainScreen />} />
                    </>
                ),
                about: () => <Route path="/" element={<AboutScreen />} />,
                settings: () => (
                    <>
                        <Route
                            path="/"
                            element={
                                <SettingsScreen
                                    selectedItem={SettingsMenuItem.General}
                                />
                            }
                        />
                        {...Object.values(SettingsMenuItem).map((key) => (
                            <Route
                                path={key}
                                element={
                                    <SettingsScreen
                                        selectedItem={key as SettingsMenuItem}
                                    />
                                }
                            />
                        ))}
                        <Route
                            path={`${SettingsMenuItem.TTSEngine}/:engineId`}
                            element={<TtsEngineSettingsScreen />}
                        />
                        <Route
                            path={`${SettingsMenuItem.TTSPreferredVoices}/:lang`}
                            element={<PreferredVoicesLanguageScreen />}
                        />
                    </>
                ),
            }}
        />
    )
}

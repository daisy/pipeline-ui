import { useWindowStore } from 'renderer/store'
import {
    save,
    setLastUsedScriptOptionOverrides,
    setScriptFrequency,
    setSortScriptsByFrequency,
    setSuggestOptionValues,
} from 'shared/data/slices/settings'
const { App } = window

export function History({ newSettings }) {
    // the live settings, so that the button follows changes in the history
    const { settings } = useWindowStore()
    const hasHistory =
        settings.scriptFrequency?.length > 0 ||
        settings.lastUsedScriptOptionOverrides?.length > 0

    let clearHistory = async () => {
        const confirmed = await App.showMessageBoxYesNo(
            'Are you sure you want to clear the script and option history? This cannot be undone.'
        )
        if (!confirmed) return
        App.store.dispatch(setScriptFrequency([]))
        App.store.dispatch(setLastUsedScriptOptionOverrides([]))
        App.store.dispatch(save())
    }
    let onSuggestOptionValuesChanged = (e) => {
        App.store.dispatch(setSuggestOptionValues(e.target.checked))
        App.store.dispatch(save())
    }
    let onPrioritizeScriptsChanged = (e) => {
        App.store.dispatch(setSortScriptsByFrequency(e.target.checked))
        App.store.dispatch(save())
    }

    return (
        <>
            <div className="field">
                <label htmlFor="prioritizeScripts">
                    Prioritize frequently-used scripts
                </label>
                <input
                    type="checkbox"
                    id="prioritizeScripts"
                    checked={newSettings.sortScriptsByFrequency}
                    onChange={onPrioritizeScriptsChanged}
                />
            </div>
            <div className="field">
                <label htmlFor="suggestOptions">
                    Prefill last-used option values
                </label>
                <input
                    type="checkbox"
                    id="suggestOptions"
                    checked={newSettings.suggestOptionValues}
                    onChange={onSuggestOptionValuesChanged}
                />
            </div>

            <button
                type="button"
                disabled={!hasHistory}
                onClick={(e) => clearHistory()}
            >
                Clear script and option history
            </button>
        </>
    )
}

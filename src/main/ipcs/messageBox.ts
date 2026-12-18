// fetch a resource and return the result to the renderer
// this is meant as a one-off utility for special cases
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC_EVENT_messageBoxYesNo } from '../../shared/main-renderer-events'
import { MainWindowInstance } from 'main/windows'

function showMessageBoxYesNo(
    msg: string,
    parent: BrowserWindow = MainWindowInstance
) {
    if (msg.length == 0) return false

    const result = dialog.showMessageBoxSync(parent, {
        message: msg,
        buttons: ['Yes', 'No'],
    })
    return result !== 1
}

function setupMessageBoxEvent() {
    ipcMain.handle(IPC_EVENT_messageBoxYesNo, async (event, payload) => {
        // Attach the dialog to the window that asked. Attached to the main window,
        // it would bring that window in front of Settings.
        let res = showMessageBoxYesNo(
            payload,
            BrowserWindow.fromWebContents(event.sender) ?? undefined
        )
        return res
    })
}
export { setupMessageBoxEvent, showMessageBoxYesNo }

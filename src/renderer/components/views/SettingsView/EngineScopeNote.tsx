/*
On an external engine, say whose engine settings a page changes: this client's
own (per-client /properties, #315) or, for an admin, everyone's (global
/admin/properties). Same order as propertyScope in shared/data/slices/pipeline.
Shows nothing for the built-in engine.
*/
import { useWindowStore } from 'renderer/store'

export function EngineScopeNote() {
    const { pipeline, settings } = useWindowStore()
    const capability = pipeline.clientCapability
    if (
        !BUILD_ENABLE_EXTERNAL_ENGINE ||
        settings.engineMode !== 'external' ||
        !capability
    ) {
        return null
    }
    const ws = settings.externalEngine?.webservice
    const engine = ws
        ? `the external engine at ${ws.host}:${ws.port}`
        : 'the external engine'
    const account = settings.externalEngine?.authId
    const signedIn = account ? (
        <>
            , signed in as <strong>{account}</strong>
        </>
    ) : null

    if (capability.canUseAdminEndpoints) {
        return (
            <p className="info engine-scope-note">
                These settings change {engine} for everyone who uses it
                {signedIn}.
            </p>
        )
    }
    if ((capability.clientProperties?.length ?? 0) > 0) {
        return (
            <p className="info engine-scope-note">
                These settings apply to your jobs on {engine}
                {signedIn}.
            </p>
        )
    }
    return (
        <p className="info engine-scope-note">
            Only an administrator can change these settings on {engine}.
            {account && (
                <>
                    {' '}
                    You are signed in as <strong>{account}</strong>.
                </>
            )}
        </p>
    )
}

declare const BUILD_LOG_LEVEL: string | undefined
declare const BUILD_ENABLE_OCR: boolean
declare const BUILD_ENABLE_EXTERNAL_ENGINE: boolean
declare const BUILD_DETAILS: string | undefined
declare const BUILD_VERSION: string | undefined
// main process only
declare const BUILD_TYPE:
    | 'release'
    | 'experimental'
    | 'snapshot'
    | 'test-snapshot'
    | 'dev'
declare const BUILD_OPENPANEL_CLIENT_ID: string
declare const BUILD_OPENPANEL_CLIENT_SECRET: string

declare module '*.css'
declare module '*.scss'
declare module '*.sass'
declare module '*.jpeg'
declare module '*.jpg'
declare module '*.png'
declare module '*.svg'
declare module '*.gif'

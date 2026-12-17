// Credential properties, entered by the user to connect a cloud engine
export const enginePropertyKeys = [
    'org.daisy.pipeline.tts.azure.key',
    'org.daisy.pipeline.tts.azure.region',
    'org.daisy.pipeline.tts.google.apikey',
    'org.daisy.pipeline.tts.aws.accesskey',
    'org.daisy.pipeline.tts.aws.secretkey',
    'org.daisy.pipeline.tts.aws.region',
]
// Engines that need credentials before they can be used
export const cloudEngineIds = [
    'org.daisy.pipeline.tts.azure',
    'org.daisy.pipeline.tts.google',
    'org.daisy.pipeline.tts.aws',
]

// Fuzzy voice matching (#438)
export const TTS_FUZZY_PROPERTY = 'org.daisy.pipeline.tts.fuzzy'

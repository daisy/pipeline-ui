// a browse button with a non-editable text field showing the selected file
import { useEffect, useState } from 'react'
import { FileInput, FileInputProps } from './FileInput'
import { getArr0 } from 'renderer/utils'
import { File, FileAsType } from './File'

const { App } = window
// a text input field with a browse button
const SingleFileInput: React.FC<FileInputProps> = ({
    elemId,
    fieldLabelId,
    mediaType = ['*'],
    onChange,
    allowFile = true,
    allowFolder = false,
    initialValue = [''],
    enabled = true,
    required = false,
}) => {
    const [file, setFile] = useState<string>(getArr0(initialValue) ?? '')
    // follow changes made outside this field, e.g. the "default" and
    // "last-used" buttons
    const initialFile = getArr0(initialValue) ?? ''
    useEffect(() => {
        setFile(initialFile)
    }, [initialFile])
    let isValid = () => required && file && file.trim() != ''
    // debug("SingleFileInput initialValue", initialValue)
    let getLabel = () => {
        let str = ''
        if (allowFile) {
            str += 'file'
            if (allowFolder) {
                str += ' or folder'
            }
        } else if (allowFolder) {
            str += 'folder'
        }

        return str
    }
    return (
        <div className="single-file-input">
            <FileInput
                elemId={elemId}
                fieldLabelId={fieldLabelId}
                allowFile={allowFile}
                allowFolder={allowFolder}
                allowMultiSelections={false}
                mediaType={mediaType}
                onChange={(values) => {
                    if (values && values.length > 0) {
                        setFile(values[0])
                        onChange?.(values)
                    }
                }}
                enabled={enabled}
                label={`Select ${getLabel()}`}
            />
            {file != '' && (
                <>
                    <File
                        fileUrlOrPath={file}
                        showAsType={FileAsType.AS_PATH}
                    />
                </>
            )}

            {required && !isValid() && (
                <p className="error">
                    {getLabel().charAt(0).toUpperCase() + getLabel().slice(1)}{' '}
                    required
                </p>
            )}
        </div>
    )
}

export { SingleFileInput }

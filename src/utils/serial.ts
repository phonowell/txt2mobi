export const SERIAL_SUFFIX = /-\d+$/

export const normalizeSerial = (name: string) => name.replace(SERIAL_SUFFIX, '')

export const bookNameKey = (name: string) => name.normalize('NFC').toLowerCase()

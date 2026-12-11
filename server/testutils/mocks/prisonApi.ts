import fs from 'node:fs'
import type { Readable } from 'node:stream'

/** Returns the JPEG as returned by prison-api, not the usual placeholder PNG */
// eslint-disable-next-line import/prefer-default-export
export function mockPhotoReadable(): Promise<Readable> {
  return Promise.resolve(fs.createReadStream('assets/images/photo-unavailable.jpeg'))
}

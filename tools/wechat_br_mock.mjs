// Reuse each test's normal read hook so package activation and injected read failures remain checked.
import assert from 'node:assert/strict'
import { brotliDecompressSync } from 'node:zlib'
export function readCompressedFile({ compressionAlgorithm, success, ...options }) {
  assert.equal(compressionAlgorithm, 'br')
  this.readFile({...options, success: ({data}) => success({data: brotliDecompressSync(new Uint8Array(data))})})
}

'use strict';

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23,
  27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2,
  2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65,
  97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097,
  6145, 8193, 12289, 16385, 24577];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const crcTable = new Uint32Array(256);
for (let i = 0; i < crcTable.length; i++) {
  let value = i;
  for (let j = 0; j < 8; j++) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  crcTable[i] = value;
}

function crc32(bytes, start, end) {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function uint16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function uint32(bytes, offset) {
  return (uint16(bytes, offset) | (uint16(bytes, offset + 2) << 16)) >>> 0;
}

class BitReader {
  constructor(bytes, offset) {
    this.bytes = bytes;
    this.bit = offset * 8;
  }

  peek(count) {
    // A 15-bit Huffman code spans at most three bytes. Bytes read ahead
    // from the gzip trailer do not advance the compressed stream position.
    const offset = Math.floor(this.bit / 8);
    const word = this.bytes[offset] | (this.bytes[offset + 1] << 8) |
      (this.bytes[offset + 2] << 16);
    return (word >>> (this.bit & 7)) & ((1 << count) - 1);
  }

  read(count) {
    const value = this.peek(count);
    this.bit += count;
    if (this.bit > this.bytes.length * 8) throw new Error('Truncated deflate stream');
    return value;
  }
}

function huffman(lengths) {
  const counts = new Uint16Array(16);
  const next = new Uint16Array(16);
  let max = 0;
  for (const length of lengths) {
    if (length) counts[length]++;
    if (length > max) max = length;
  }

  const table = new Uint16Array(1 << max);
  let code = 0;
  for (let length = 1; length <= max; length++) {
    code = (code + counts[length - 1]) << 1;
    if (code + counts[length] > (1 << length)) throw new Error('Oversubscribed deflate tree');
    next[length] = code;
  }
  for (let symbol = 0; symbol < lengths.length; symbol++) {
    const length = lengths[symbol];
    if (length === 0) continue;
    let canonical = next[length]++;
    let reversed = 0;
    for (let i = 0; i < length; i++) {
      reversed = (reversed << 1) | (canonical & 1);
      canonical >>>= 1;
    }
    for (let i = reversed; i < table.length; i += 1 << length) {
      table[i] = (symbol << 4) | length;
    }
  }
  return { table, max };
}

function readSymbol(reader, tree) {
  const entry = tree.table[reader.peek(tree.max)];
  if (entry === 0) throw new Error('Invalid deflate Huffman code');
  reader.bit += entry & 15;
  if (reader.bit > reader.bytes.length * 8) throw new Error('Truncated deflate stream');
  return entry >>> 4;
}

const fixedLiterals = new Uint8Array(288);
fixedLiterals.fill(8, 0, 144);
fixedLiterals.fill(9, 144, 256);
fixedLiterals.fill(7, 256, 280);
fixedLiterals.fill(8, 280);
const fixedTrees = [huffman(fixedLiterals), huffman(new Uint8Array(32).fill(5))];

function dynamicTrees(reader) {
  const literalCount = reader.read(5) + 257;
  const distanceCount = reader.read(5) + 1;
  const codeCount = reader.read(4) + 4;
  if (literalCount > 286) throw new Error('Invalid deflate literal count');
  const codeLengths = new Uint8Array(19);
  for (let i = 0; i < codeCount; i++) codeLengths[CODE_ORDER[i]] = reader.read(3);
  const codes = huffman(codeLengths);
  const lengths = new Uint8Array(literalCount + distanceCount);

  for (let i = 0; i < lengths.length;) {
    const value = readSymbol(reader, codes);
    if (value < 16) {
      lengths[i++] = value;
      continue;
    }
    if (value === 16 && i === 0) throw new Error('Missing prior deflate code length');
    const repeat = value === 16 ? reader.read(2) + 3
      : value === 17 ? reader.read(3) + 3 : reader.read(7) + 11;
    if (i + repeat > lengths.length) throw new Error('Too many deflate code lengths');
    if (value === 16) lengths.fill(lengths[i - 1], i, i + repeat);
    i += repeat;
  }
  if (lengths[256] === 0) throw new Error('Missing deflate end-of-block code');
  return [huffman(lengths.subarray(0, literalCount)), huffman(lengths.subarray(literalCount))];
}

class Output {
  constructor(initialSize) {
    this.bytes = new Uint8Array(initialSize);
    this.length = 0;
  }

  reserve(additional) {
    const required = this.length + additional;
    if (required <= this.bytes.length) return;
    const larger = new Uint8Array(Math.max(required, this.bytes.length * 2));
    larger.set(this.bytes);
    this.bytes = larger;
  }
}

function inflate(bytes, offset, output) {
  const reader = new BitReader(bytes, offset);
  const memberStart = output.length;
  let final;
  do {
    final = reader.read(1);
    const type = reader.read(2);
    if (type === 0) {
      reader.bit = Math.ceil(reader.bit / 8) * 8;
      const length = reader.read(16);
      if ((length ^ 0xffff) !== reader.read(16)) throw new Error('Invalid stored block length');
      const start = reader.bit / 8;
      if (start + length > bytes.length) throw new Error('Truncated stored block');
      output.reserve(length);
      output.bytes.set(bytes.subarray(start, start + length), output.length);
      output.length += length;
      reader.bit += length * 8;
      continue;
    }
    if (type === 3) throw new Error('Invalid deflate block type');
    const [literals, distances] = type === 1 ? fixedTrees : dynamicTrees(reader);
    for (;;) {
      const symbol = readSymbol(reader, literals);
      if (symbol < 256) {
        if (output.length === output.bytes.length) output.reserve(1);
        output.bytes[output.length++] = symbol;
        continue;
      }
      if (symbol === 256) break;
      const index = symbol - 257;
      if (index >= LENGTH_BASE.length) throw new Error('Invalid deflate match length');
      const length = LENGTH_BASE[index] + reader.read(LENGTH_EXTRA[index]);
      const code = readSymbol(reader, distances);
      if (code >= DISTANCE_BASE.length) throw new Error('Invalid deflate distance code');
      const distance = DISTANCE_BASE[code] + reader.read(code < 4 ? 0 : (code >>> 1) - 1);
      let source = output.length - distance;
      if (source < memberStart) throw new Error('Deflate distance extends before the member');
      output.reserve(length);
      const end = output.length + length;
      // Matches can overlap their destination.
      for (; output.length < end; output.length++) output.bytes[output.length] = output.bytes[source++];
    }
  } while (!final);
  return Math.ceil(reader.bit / 8);
}

function skipString(bytes, offset) {
  while (offset < bytes.length && bytes[offset] !== 0) offset++;
  if (offset === bytes.length) throw new Error('Truncated gzip header string');
  return offset + 1;
}

function gzipHeader(bytes, offset) {
  const start = offset;
  if (offset + 10 > bytes.length || bytes[offset] !== 31 || bytes[offset + 1] !== 139 ||
      bytes[offset + 2] !== 8 || (bytes[offset + 3] & 0xe0)) {
    throw new Error('Invalid gzip header');
  }
  const flags = bytes[offset + 3];
  offset += 10;
  if (flags & 4) {
    if (offset + 2 > bytes.length) throw new Error('Truncated gzip extra field');
    offset += 2 + uint16(bytes, offset);
    if (offset > bytes.length) throw new Error('Truncated gzip extra field');
  }
  if (flags & 8) offset = skipString(bytes, offset);
  if (flags & 16) offset = skipString(bytes, offset);
  if (flags & 2) {
    if (offset + 2 > bytes.length || (crc32(bytes, start, offset) & 0xffff) !== uint16(bytes, offset)) {
      throw new Error('Invalid gzip header CRC');
    }
    offset += 2;
  }
  return offset;
}

function gunzipSync(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const output = new Output(Math.max(32, Math.min(bytes.length * 3, 4 * 1024 * 1024)));
  let offset = 0;
  do {
    const start = output.length;
    offset = inflate(bytes, gzipHeader(bytes, offset), output);
    if (offset + 8 > bytes.length) throw new Error('Truncated gzip trailer');
    if (uint32(bytes, offset) !== crc32(output.bytes, start, output.length)) {
      throw new Error('Invalid gzip CRC32');
    }
    if (uint32(bytes, offset + 4) !== ((output.length - start) >>> 0)) {
      throw new Error('Invalid gzip ISIZE');
    }
    offset += 8;
  } while (offset < bytes.length);
  return output.bytes.subarray(0, output.length);
}

function utf8Decode(bytes) {
  const chunks = [];
  const codes = [];
  let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  while (i < bytes.length) {
    const lead = bytes[i++];
    let value = 0xfffd;
    if (lead < 0x80) {
      value = lead;
    } else if (lead >= 0xc2 && lead <= 0xf4) {
      const count = lead < 0xe0 ? 1 : lead < 0xf0 ? 2 : 3;
      let code = lead & (0x7f >>> (count + 1));
      let j = 0;
      for (; j < count && i < bytes.length; j++) {
        const byte = bytes[i];
        const low = j === 0 && lead === 0xe0 ? 0xa0 : j === 0 && lead === 0xf0 ? 0x90 : 0x80;
        const high = j === 0 && lead === 0xed ? 0x9f : j === 0 && lead === 0xf4 ? 0x8f : 0xbf;
        if (byte < low || byte > high) break;
        code = (code << 6) | (byte & 63);
        i++;
      }
      if (j === count) value = code;
    }
    if (value > 0xffff) {
      value -= 0x10000;
      codes.push(0xd800 | (value >>> 10), 0xdc00 | (value & 1023));
    } else {
      codes.push(value);
    }
    if (codes.length >= 8192) {
      chunks.push(String.fromCharCode.apply(null, codes));
      codes.length = 0;
    }
  }
  if (codes.length) chunks.push(String.fromCharCode.apply(null, codes));
  return chunks.join('');
}

module.exports = { gunzipSync, utf8Decode };

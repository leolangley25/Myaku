/* One file read out of a zip archive, without a dependency.
 *
 * The Health app shares its export as export.zip. On an iPhone, unzipping it means
 * a detour through the Files app, and the XML inside is around ten times the size
 * of the archive, which matters over a tunnel that may cap the size of an upload.
 * So the archive is accepted as it is.
 *
 * Where each entry starts and how long it is is written in the central directory at
 * the end of the archive, so the upload is saved to a temporary file first and the
 * one entry wanted is then streamed out of it and inflated. ZIP64 is handled,
 * because an export with years of watch data can pass four gigabytes unpacked.
 */

const fs = require("fs");
const zlib = require("zlib");

const SIG = { eocd: 0x06054b50, locator64: 0x07064b50, eocd64: 0x06064b50, central: 0x02014b50, local: 0x04034b50 };
const MAX32 = 0xffffffff;

async function readAt(fh, position, length) {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await fh.read(buf, 0, length, position);
  return buf.subarray(0, bytesRead);
}

/* The entry whose name passes match(), as { name, method, start, compressed }, or
   null when the file is not a readable archive or holds no such entry. */
async function findEntry(file, match) {
  const fh = await fs.promises.open(file, "r");
  try {
    const { size } = await fh.stat();
    const tailLength = Math.min(size, 65535 + 22 + 20);
    const tail = await readAt(fh, size - tailLength, tailLength);
    let at = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === SIG.eocd) {
        at = i;
        break;
      }
    }
    if (at < 0) return null;

    let count = tail.readUInt16LE(at + 10);
    let dirSize = tail.readUInt32LE(at + 12);
    let dirOffset = tail.readUInt32LE(at + 16);
    if (count === 0xffff || dirSize === MAX32 || dirOffset === MAX32) {
      const locator = at - 20;
      if (locator < 0 || tail.readUInt32LE(locator) !== SIG.locator64) return null;
      const record = await readAt(fh, Number(tail.readBigUInt64LE(locator + 8)), 56);
      if (record.length < 56 || record.readUInt32LE(0) !== SIG.eocd64) return null;
      count = Number(record.readBigUInt64LE(32));
      dirSize = Number(record.readBigUInt64LE(40));
      dirOffset = Number(record.readBigUInt64LE(48));
    }

    const dir = await readAt(fh, dirOffset, dirSize);
    let p = 0;
    for (let n = 0; n < count && p + 46 <= dir.length; n++) {
      if (dir.readUInt32LE(p) !== SIG.central) return null;
      const method = dir.readUInt16LE(p + 10);
      let compressed = dir.readUInt32LE(p + 20);
      let uncompressed = dir.readUInt32LE(p + 24);
      const nameLength = dir.readUInt16LE(p + 28);
      const extraLength = dir.readUInt16LE(p + 30);
      const commentLength = dir.readUInt16LE(p + 32);
      let offset = dir.readUInt32LE(p + 42);
      const name = dir.toString("utf8", p + 46, p + 46 + nameLength);

      // ZIP64 keeps the full sizes and offset in an extra field, in this order.
      for (let e = p + 46 + nameLength, end = e + extraLength; e + 4 <= end; ) {
        const id = dir.readUInt16LE(e);
        const length = dir.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let q = e + 4;
          if (uncompressed === MAX32) { uncompressed = Number(dir.readBigUInt64LE(q)); q += 8; }
          if (compressed === MAX32) { compressed = Number(dir.readBigUInt64LE(q)); q += 8; }
          if (offset === MAX32) offset = Number(dir.readBigUInt64LE(q));
        }
        e += 4 + length;
      }

      if (match(name)) {
        const local = await readAt(fh, offset, 30);
        if (local.length < 30 || local.readUInt32LE(0) !== SIG.local) return null;
        // The local header's own name and extra lengths can differ from the directory's.
        const start = offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
        return { name, method, start, compressed, uncompressed };
      }
      p += 46 + nameLength + extraLength + commentLength;
    }
    return null;
  } finally {
    await fh.close();
  }
}

/* The entry's contents as a stream: stored entries as they are, deflated ones
   inflated on the way through. Any other method is refused. */
function entryStream(file, entry) {
  if (entry.method !== 0 && entry.method !== 8) {
    throw Object.assign(new Error("That archive uses a compression this import cannot read, so unzip it and choose export.xml"), { status: 422 });
  }
  const raw = fs.createReadStream(file, { start: entry.start, end: entry.start + Math.max(entry.compressed, 1) - 1 });
  if (entry.method === 0) return raw;
  const inflate = zlib.createInflateRaw();
  raw.on("error", (err) => inflate.destroy(err));
  return raw.pipe(inflate);
}

module.exports = { findEntry, entryStream };

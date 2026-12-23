// Reads what the camera wrote in a photo (EXIF), only the known parts of it. They are written again from
// scratch, so nothing else goes along: the thumbnail inside the file, which would show what was cut or
// hidden, and the blocks of each maker, which nobody documents.

type Group = 'IFD0' | 'IFD2' | 'IFD3';
export type Details = Partial<Record<Group, Record<string, string>>>;

/** The names the writer gives to the tags. IFD2 is about the shot and IFD3 about the place. */
const KEPT: Record<Group, Record<number, string>> = {
  IFD0: { 0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0132: 'DateTime', 0x013b: 'Artist', 0x8298: 'Copyright' },
  IFD2: {
    0x829a: 'ExposureTime',
    0x829d: 'FNumber',
    0x8822: 'ExposureProgram',
    0x8827: 'ISOSpeedRatings',
    0x9003: 'DateTimeOriginal',
    0x9004: 'DateTimeDigitized',
    0x9204: 'ExposureBiasValue',
    0x9207: 'MeteringMode',
    0x9209: 'Flash',
    0x920a: 'FocalLength',
    0xa405: 'FocalLengthIn35mmFilm',
    0xa433: 'LensMake',
    0xa434: 'LensModel',
  },
  IFD3: {
    1: 'GPSLatitudeRef',
    2: 'GPSLatitude',
    3: 'GPSLongitudeRef',
    4: 'GPSLongitude',
    5: 'GPSAltitudeRef',
    6: 'GPSAltitude',
    7: 'GPSTimeStamp',
    16: 'GPSImgDirectionRef',
    17: 'GPSImgDirection',
    29: 'GPSDateStamp',
  },
};

const EXIF_POINTER = 0x8769;
const GPS_POINTER = 0x8825;

/** Bytes for each value, by the number of its type. */
const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
const LONGEST = 2000;

/** What is not written is as if it were not there: a broken block never stops a photo from being converted. */
export function readDetails(exif: Buffer | undefined): Details {
  if (!exif) return {};
  try {
    return readTiff(exif.subarray(0, 4).toString('latin1') === 'Exif' ? exif.subarray(6) : exif);
  } catch {
    return {};
  }
}

function readTiff(data: Buffer): Details {
  const little = data.subarray(0, 2).toString('latin1') === 'II';
  const u16 = (at: number) => (little ? data.readUInt16LE(at) : data.readUInt16BE(at));
  const u32 = (at: number) => (little ? data.readUInt32LE(at) : data.readUInt32BE(at));
  const i32 = (at: number) => (little ? data.readInt32LE(at) : data.readInt32BE(at));
  const details: Details = {};

  const valueOf = (type: number, count: number, at: number): string => {
    if (type === 2) return data.subarray(at, at + count).toString('utf8').replace(/\0[\s\S]*$/, '').trim();
    const one = (index: number): string => {
      const place = at + index * SIZES[type]!;
      if (type === 3) return String(u16(place));
      if (type === 4) return String(u32(place));
      if (type === 9) return String(i32(place));
      if (type === 5) return `${u32(place)}/${u32(place + 4)}`;
      if (type === 10) return `${i32(place)}/${i32(place + 4)}`;
      return String(data.readUInt8(place));
    };
    return Array.from({ length: count }, (_, index) => one(index)).join(' ');
  };

  const readGroup = (group: Group, start: number): void => {
    const count = u16(start);
    for (let index = 0; index < count; index++) {
      const entry = start + 2 + index * 12;
      if (entry + 12 > data.length) return;
      const tag = u16(entry);
      if (group === 'IFD0' && tag === EXIF_POINTER) readGroupSafely('IFD2', u32(entry + 8));
      else if (group === 'IFD0' && tag === GPS_POINTER) readGroupSafely('IFD3', u32(entry + 8));
      const name = KEPT[group][tag];
      const type = u16(entry + 2);
      const length = u32(entry + 4) * (SIZES[type] ?? 0);
      if (!name || !length || length > LONGEST) continue;
      const at = length <= 4 ? entry + 8 : u32(entry + 8);
      if (at + length > data.length) continue;
      const value = valueOf(type, u32(entry + 4), at);
      // Zero below the line is how cameras say "unknown".
      if (value && !/\/0(?: |$)/.test(value)) (details[group] ??= {})[name] = value;
    }
  };
  const readGroupSafely = (group: Group, start: number): void => {
    try {
      readGroup(group, start);
    } catch {
      // The other groups are still worth keeping.
    }
  };
  readGroup('IFD0', u32(4));
  return details;
}

export const hasDetails = (details: Details): boolean => Object.keys(details).length > 0;
export const hasPlace = (details: Details): boolean => Boolean(details.IFD3?.GPSLatitude);

import dicomParser, { type DataSet } from "dicom-parser";

const CT = "1.2.840.10008.5.1.4.1.1.2";
const ENHANCED_CT = ["1.2.840.10008.5.1.4.1.1.2.1", "1.2.840.10008.5.1.4.1.1.2.2"];
const SEG = "1.2.840.10008.5.1.4.1.1.66.4";
const OTHER_MASKS = ["1.2.840.10008.5.1.4.1.1.66.5", "1.2.840.10008.5.1.4.1.1.66.7", "1.2.840.10008.5.1.4.1.1.481.3"];
const NATIVE = ["1.2.840.10008.1.2", "1.2.840.10008.1.2.1", "1.2.840.10008.1.2.2"];
const PIXELS = "x7fe00010";
const MAX_HEADER_BYTES = 8 * 1024 ** 2;
const MAX_SLICE_PIXELS = 2048 ** 2;
const POSITION_TOLERANCE_MM = 0.01;
const REFERENCE_PREVIEW_LIMIT_MM = 0.5;
const DIRECTION_TOLERANCE = 0.0001;

type Input = { file: File; path: string };
type Geometry = { position: number[]; orientation: number[]; spacing: number[] };
type Reference = { uid: string; frame?: number };
type Image = Input & {
  uid: string; study: string; series: string; frameOfReference: string | undefined;
  rows: number; columns: number; pixelOffset: number; littleEndian: boolean;
};
export type CtSlice = Image & {
  geometry: Geometry; seriesNumber: number | undefined; bits: number;
  signed: boolean; inverted: boolean; slope: number; intercept: number;
};
type Segment = { number: number; label: string };
type MaskFrame = { index: number; segment: Segment; geometry: Geometry; references: Reference[] };
type Mask = Image & {
  frames: MaskFrame[]; sourceSeries: Map<string, Set<string>>; maximum: number; binary: boolean;
};
export type Overlay = { mask: Mask; frame: MaskFrame; referenceOnly: boolean };
export type ReviewSeries = {
  id: string; study: string; slices: CtSlice[]; overlays: Map<string, Overlay[]>;
};
type ReviewIssue = { path: string; reason: string };
export type DicomReview = {
  series: ReviewSeries[]; issues: ReviewIssue[]; ctCount: number; maskCount: number; matchedMasks: number; referenceOnlyMasks: number;
};

function items(data: DataSet | undefined, tag: string): DataSet[] {
  return data?.elements[tag]?.items?.flatMap((item) => item.dataSet ? [item.dataSet] : []) ?? [];
}

function vector(data: DataSet | undefined, tag: string, length: number) {
  const values = data?.string(tag)?.split("\\").map((part) => part.trim() ? Number(part) : NaN);
  if (!values || values.length !== length || values.some((value) => !Number.isFinite(value))) {
    throw new Error("La geometría DICOM está incompleta.");
  }
  return values;
}

function dot(a: number[], b: number[]) {
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

function normal(orientation: number[]) {
  const [a, b, c, d, e, f] = orientation;
  return [b * f - c * e, c * d - a * f, a * e - b * d];
}

function geometry(position: DataSet | undefined, orientation: DataSet | undefined, measures: DataSet | undefined): Geometry {
  const directions = vector(orientation, "x00200037", 6);
  const first = directions.slice(0, 3);
  const second = directions.slice(3);
  const spacing = vector(measures, "x00280030", 2);
  if (Math.abs(dot(first, first) - 1) > DIRECTION_TOLERANCE || Math.abs(dot(second, second) - 1) > DIRECTION_TOLERANCE
    || Math.abs(dot(first, second)) > DIRECTION_TOLERANCE || spacing.some((value) => value <= 0)) {
    throw new Error("La orientación o el espaciado DICOM no son válidos.");
  }
  return { orientation: directions, spacing, position: vector(position, "x00200032", 3) };
}

function close(a: number[], b: number[], tolerance: number) {
  return a.every((value, index) => Math.abs(value - b[index]) <= tolerance);
}

async function readHeader(file: File) {
  const limit = Math.min(file.size, MAX_HEADER_BYTES);
  let size = Math.min(limit, 64 * 1024);
  while (true) {
    try {
      const bytes = new Uint8Array(await file.slice(0, size).arrayBuffer());
      // Part 10 marker allows us to reject unrelated sidecars without guessing a transfer syntax.
      if (bytes[128] !== 68 || bytes[129] !== 73 || bytes[130] !== 67 || bytes[131] !== 77) return;
      const data = dicomParser.parseDicom(bytes, { untilTag: PIXELS });
      if (size === limit || data.elements[PIXELS]) return data;
    } catch {
      if (size === limit) return;
    }
    size = Math.min(size * 4, limit);
  }
}

function readImage(input: Input, data: DataSet, pixelBytes: number): Image {
  const uid = data.string("x00080018");
  const study = data.string("x0020000d");
  const series = data.string("x0020000e");
  const rows = data.uint16("x00280010") ?? 0;
  const columns = data.uint16("x00280011") ?? 0;
  const pixels = data.elements[PIXELS];
  const syntax = data.string("x00020010") ?? "";
  if (!uid || !study || !series || !rows || !columns || rows * columns > MAX_SLICE_PIXELS) {
    throw new Error("Identificadores o dimensiones DICOM inválidos.");
  }
  if (!NATIVE.includes(syntax) || pixels?.hadUndefinedLength) {
    throw new Error("La sintaxis de transferencia requiere un decodificador adicional.");
  }
  const paddedLength = pixelBytes + pixelBytes % 2;
  if (!pixels || pixels.length !== paddedLength || pixels.dataOffset + pixels.length > input.file.size) {
    throw new Error("Los datos de píxeles están incompletos o tienen una longitud inesperada.");
  }
  return {
    ...input, uid, study, series, rows, columns, pixelOffset: pixels.dataOffset,
    frameOfReference: data.string("x00200052"), littleEndian: syntax !== NATIVE[2],
  };
}

function readCt(input: Input, data: DataSet): CtSlice {
  const photometric = data.string("x00280004");
  const bits = data.uint16("x00280101") ?? 0;
  const highBit = data.uint16("x00280102") ?? -1;
  const representation = data.uint16("x00280103");
  if ((data.intString("x00280008") ?? 1) !== 1 || data.uint16("x00280002") !== 1
    || data.uint16("x00280100") !== 16 || bits < 1 || highBit !== bits - 1 || highBit > 15
    || (representation !== 0 && representation !== 1) || (photometric !== "MONOCHROME1" && photometric !== "MONOCHROME2")) {
    throw new Error("La codificación de píxeles de esta TC requiere otro decodificador.");
  }
  const image = readImage(input, data, (data.uint16("x00280010") ?? 0) * (data.uint16("x00280011") ?? 0) * 2);
  const slope = data.floatString("x00281053") ?? 1;
  const intercept = data.floatString("x00281052") ?? 0;
  if (!Number.isFinite(slope) || slope === 0 || !Number.isFinite(intercept)) throw new Error("La escala de intensidades de la TC es inválida.");
  return {
    ...image, geometry: geometry(data, data, data), seriesNumber: data.intString("x00200011"),
    bits, signed: representation === 1, inverted: photometric === "MONOCHROME1", slope, intercept,
  };
}

function readMask(input: Input, data: DataSet): Mask {
  const type = data.string("x00620001");
  const binary = type === "BINARY";
  const maximum = binary ? 1 : (data.uint16("x0062000e") ?? 0);
  const bits = binary ? 1 : 8;
  if ((type !== "BINARY" && type !== "FRACTIONAL") || maximum < 1 || maximum > 255
    || data.uint16("x00280100") !== bits || data.uint16("x00280101") !== bits
    || data.uint16("x00280102") !== bits - 1 || data.uint16("x00280103") !== 0
    || data.string("x00280004") !== "MONOCHROME2" || data.uint16("x00280002") !== 1) {
    throw new Error("Esta codificación de segmentación requiere otro decodificador.");
  }
  const perFrame = items(data, "x52009230");
  if (!perFrame.length || perFrame.length !== data.intString("x00280008")) throw new Error("Faltan metadatos por cuadro de la máscara.");
  const image = readImage(input, data, Math.ceil(perFrame.length * (data.uint16("x00280010") ?? 0) * (data.uint16("x00280011") ?? 0) * bits / 8));
  // For the retired big-endian syntax, binary OW data needs swapping within each word.
  if (binary && !image.littleEndian && data.elements[PIXELS].vr === "OW") throw new Error("La codificación binaria big-endian no está disponible.");
  const segments = new Map<number, Segment>();
  for (const item of items(data, "x00620002")) {
    const number = item.uint16("x00620004");
    if (!number || segments.has(number)) throw new Error("La máscara contiene identificadores de segmento inválidos.");
    segments.set(number, { number, label: item.string("x00620005") ?? `Segmento ${number}` });
  }
  const shared = items(data, "x52009229")[0];
  const sourceSeries = new Map<string, Set<string>>();
  for (const series of items(data, "x00081115")) {
    const uid = series.string("x0020000e");
    if (!uid) throw new Error("Falta el identificador de la serie de origen.");
    const references = sourceSeries.get(uid) ?? new Set<string>();
    for (const instance of items(series, "x0008114a")) {
      const ref = instance.string("x00081155");
      if (!ref) throw new Error("Falta el identificador de una imagen referenciada.");
      references.add(ref);
    }
    sourceSeries.set(uid, references);
  }
  const frames = perFrame.map((frame, index): MaskFrame => {
    const group = (tag: string) => items(frame, tag)[0] ?? items(shared, tag)[0];
    const segment = segments.get(group("x0062000a")?.uint16("x0062000b") ?? 0);
    if (!segment) throw new Error("Un cuadro apunta a un segmento inexistente.");
    const derivation = items(frame, "x00089124");
    const references = (derivation.length ? derivation : items(shared, "x00089124"))
      .flatMap((item) => items(item, "x00082112"))
      .map((item) => {
        const uid = item.string("x00081155");
        const spatial = item.string("x0028135a");
        if (!uid || (spatial && spatial !== "YES")) throw new Error("La máscara declara una transformación espacial o una referencia inválida.");
        return { uid, frame: item.string("x00081160") ? Number(item.string("x00081160")) : undefined };
      });
    return { index, segment, references, geometry: geometry(group("x00209113"), group("x00209116"), group("x00289110")) };
  });
  return { ...image, frames, sourceSeries, maximum, binary };
}

function sameSampling(mask: Mask, frame: MaskFrame, slice: CtSlice) {
  return mask.study === slice.study && mask.rows === slice.rows && mask.columns === slice.columns
    && close(frame.geometry.spacing, slice.geometry.spacing, DIRECTION_TOLERANCE)
    && close(frame.geometry.orientation, slice.geometry.orientation, DIRECTION_TOLERANCE);
}

function canPreviewByReference(mask: Mask, frame: MaskFrame, slice: CtSlice, series: ReviewSeries) {
  // Some legacy exports reference the exact SOP instance in both sequences but use
  // a different frame of reference or have a slight through-plane displacement.
  if (frame.references.length !== 1 || !mask.sourceSeries.get(slice.series)?.has(slice.uid)) return false;
  const orientation = slice.geometry.orientation;
  const axis = normal(orientation);
  const delta = frame.geometry.position.map((value, i) => value - slice.geometry.position[i]);
  if (Math.abs(dot(delta, orientation.slice(0, 3))) > POSITION_TOLERANCE_MM
    || Math.abs(dot(delta, orientation.slice(3))) > POSITION_TOLERANCE_MM) return false;
  const distance = Math.abs(dot(delta, axis));
  if (distance > REFERENCE_PREVIEW_LIMIT_MM) return false;
  return series.slices.every((other) => other === slice
    || Math.abs(dot(other.geometry.position.map((value, i) => value - slice.geometry.position[i]), axis)) > 2 * distance + POSITION_TOLERANCE_MM);
}

function attachMask(mask: Mask, byUid: Map<string, CtSlice>, bySeries: Map<string, ReviewSeries>) {
  const assignments = mask.frames.map((frame) => {
    const candidates = frame.references.length
      ? [...new Set(frame.references.filter(({ frame }) => frame === undefined || frame === 1).map(({ uid }) => byUid.get(uid)))].filter((slice): slice is CtSlice => !!slice)
      : [...mask.sourceSeries.keys()].flatMap((id) => bySeries.get(id)?.slices ?? []);
    const matching = candidates.flatMap((slice) => {
      const referenced = mask.sourceSeries.get(slice.series);
      if (!sameSampling(mask, frame, slice)
        || frame.references.some((reference) => reference.uid !== slice.uid || (reference.frame !== undefined && reference.frame !== 1))
        || (mask.sourceSeries.size && (!referenced || (referenced.size && !referenced.has(slice.uid))))) return [];
      const exact = !!mask.frameOfReference && mask.frameOfReference === slice.frameOfReference
        && close(frame.geometry.position, slice.geometry.position, POSITION_TOLERANCE_MM);
      return exact || canPreviewByReference(mask, frame, slice, bySeries.get(slice.series)!)
        ? [{ frame, slice, referenceOnly: !exact }]
        : [];
    });
    if (matching.length !== 1) throw new Error("Hay cuadros sin una TC de origen única y con la misma geometría. Revisa las referencias y los cortes seleccionados.");
    return matching[0];
  });
  const unique = new Set(assignments.map(({ frame, slice }) => `${slice.uid}:${frame.segment.number}`));
  if (unique.size !== assignments.length) throw new Error("La máscara contiene cuadros duplicados para un mismo corte y segmento.");
  // Commit an entire SEG only after verifying every frame.
  const referenceOnly = assignments.some((assignment) => assignment.referenceOnly);
  for (const { frame, slice } of assignments) {
    const overlays = bySeries.get(slice.series)!.overlays;
    const list = overlays.get(slice.uid) ?? [];
    list.push({ frame, mask, referenceOnly });
    overlays.set(slice.uid, list);
  }
  return referenceOnly;
}

export async function reviewDicom(inputs: Input[], expectedStudy: string | null, signal: AbortSignal): Promise<DicomReview> {
  const result: DicomReview = { series: [], issues: [], ctCount: 0, maskCount: 0, matchedMasks: 0, referenceOnlyMasks: 0 };
  const byUid = new Map<string, CtSlice>();
  const bySeries = new Map<string, ReviewSeries>();
  const masks: Mask[] = [];
  const duplicateUids = new Set<string>();
  const seen = new Map<string, string>();
  const issue = (path: string, error: unknown) => result.issues.push({ path, reason: error instanceof Error ? error.message : "No se pudo leer el archivo." });
  for (const input of inputs) {
    signal.throwIfAborted();
    try {
      const data = await readHeader(input.file);
      const sop = data?.string("x00080016");
      if (!data || !sop) throw new Error("No se identificó un archivo DICOM Part 10 compatible.");
      if (sop === SEG || OTHER_MASKS.includes(sop)) result.maskCount++;
      if (sop === CT || ENHANCED_CT.includes(sop)) result.ctCount++;
      if (expectedStudy && expectedStudy !== data.string("x0020000d")) throw new Error("El archivo pertenece a otro estudio DICOM.");
      const uid = data.string("x00080018");
      if (uid) {
        const previous = seen.get(uid);
        if (previous !== undefined) {
          if (!duplicateUids.has(uid)) issue(previous, new Error("Identificador de instancia duplicado en la selección."));
          duplicateUids.add(uid);
          throw new Error("Identificador de instancia duplicado en la selección.");
        }
        seen.set(uid, input.path);
      }
      if (sop === CT) {
        const slice = readCt(input, data);
        byUid.set(slice.uid, slice);
      } else if (sop === SEG) {
        masks.push(readMask(input, data));
      } else if (ENHANCED_CT.includes(sop) || OTHER_MASKS.includes(sop)) {
        throw new Error("Este tipo de TC o segmentación requiere un visor compatible.");
      } else {
        throw new Error("Objeto DICOM fuera de la revisión de TC y segmentaciones.");
      }
    } catch (err) { issue(input.path, err); }
  }
  signal.throwIfAborted();
  for (const uid of duplicateUids) byUid.delete(uid);
  for (const slice of byUid.values()) {
    const group: ReviewSeries = bySeries.get(slice.series) ?? { id: slice.series, study: slice.study, slices: [], overlays: new Map() };
    group.slices.push(slice);
    bySeries.set(slice.series, group);
  }
  for (const group of bySeries.values()) {
    const first = group.slices[0];
    if (group.slices.some((slice) => slice.study !== first.study || slice.frameOfReference !== first.frameOfReference
      || !close(slice.geometry.orientation, first.geometry.orientation, DIRECTION_TOLERANCE))) {
      bySeries.delete(group.id);
      for (const slice of group.slices) byUid.delete(slice.uid);
      issue(first.path, new Error("La serie contiene orientaciones o referencias incompatibles entre cortes."));
      continue;
    }
    const axis = normal(first.geometry.orientation);
    group.slices.sort((a, b) => dot(a.geometry.position, axis) - dot(b.geometry.position, axis));
  }
  for (const mask of masks) {
    if (duplicateUids.has(mask.uid)) continue;
    try {
      if (attachMask(mask, byUid, bySeries)) result.referenceOnlyMasks++;
      else result.matchedMasks++;
    } catch (err) { issue(mask.path, err); }
  }
  result.series = [...bySeries.values()];
  return result;
}

export async function readCtPixels(slice: CtSlice) {
  const pixels = await slice.file.slice(slice.pixelOffset, slice.pixelOffset + slice.rows * slice.columns * 2).arrayBuffer();
  return new DataView(pixels);
}

export function ctValue(pixels: DataView, slice: CtSlice, index: number) {
  const range = 2 ** slice.bits;
  let value = pixels.getUint16(index * 2, slice.littleEndian) & (range - 1);
  if (slice.signed && value >= range / 2) value -= range;
  return value * slice.slope + slice.intercept;
}

export async function readOverlay(overlay: Overlay) {
  const { mask, frame } = overlay;
  const size = mask.rows * mask.columns;
  const start = frame.index * size;
  const { binary } = mask;
  const first = binary ? Math.floor(start / 8) : start;
  const last = binary ? Math.ceil((start + size) / 8) : start + size;
  const raw = new Uint8Array(await mask.file.slice(mask.pixelOffset + first, mask.pixelOffset + last).arrayBuffer());
  if (!binary && raw.some((value) => value > mask.maximum)) throw new Error("La máscara contiene valores fuera del intervalo declarado.");
  if (!binary) return raw;
  const values = new Uint8Array(size);
  const offset = start % 8;
  for (let index = 0; index < size; index++) {
    const bit = offset + index;
    values[index] = (raw[bit >> 3] >> (bit % 8)) & 1;
  }
  return values;
}

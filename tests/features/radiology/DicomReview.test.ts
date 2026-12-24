// @vitest-environment node
import { expect, it } from "vitest";
import { ctValue, readCtPixels, readOverlay, reviewDicom } from "@/features/radiology/services/dicomReview";

const CT = "1.2.840.10008.5.1.4.1.1.2";
const SEG = "1.2.840.10008.5.1.4.1.1.66.4";
const study = "1.2.3";
const series = "1.2.3.1";
const frameOfReference = "1.2.3.2";
const orientation = "1\\0\\0\\0\\1\\0";
const spacing = "0.5\\0.5";

function u16(value: number) {
  const bytes = Buffer.alloc(2);
  bytes.writeUInt16LE(value);
  return bytes;
}

function u32(value: number) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

function element(tag: string, vr: string, value: string | number | Buffer) {
  let data = typeof value === "number" ? u16(value) : Buffer.from(value);
  if (data.length % 2) data = Buffer.concat([data, Buffer.from([typeof value === "string" && vr !== "UI" ? 32 : 0])]);
  const long = ["SQ", "OB", "OW"].includes(vr);
  return Buffer.concat([
    u16(parseInt(tag.slice(0, 4), 16)), u16(parseInt(tag.slice(4), 16)), Buffer.from(vr),
    long ? Buffer.concat([u16(0), u32(data.length)]) : u16(data.length), data,
  ]);
}

function sequence(tag: string, ...items: Buffer[][]) {
  return element(tag, "SQ", Buffer.concat(items.map((fields) => {
    const data = Buffer.concat(fields);
    return Buffer.concat([u16(0xfffe), u16(0xe000), u32(data.length), data]);
  })));
}

function file(sop: string, uid: string, seriesUid: string, reference: string, fields: Buffer[], studyUid = study) {
  const filename = `${uid}.dcm`;
  // Identical path structure for both object types. Classification uses the headers.
  return { path: `dataset/mixed/${filename}`, file: new File([
    Buffer.alloc(128), Buffer.from("DICM"),
    element("00020010", "UI", "1.2.840.10008.1.2.1"),
    element("00080016", "UI", sop), element("00080018", "UI", uid),
    element("0020000d", "UI", studyUid), element("0020000e", "UI", seriesUid), element("00200052", "UI", reference),
    element("00280002", "US", 1), element("00280004", "CS", "MONOCHROME2"),
    element("00280010", "US", 1), element("00280011", "US", 3), ...fields,
  ], filename) };
}

function ct(uid: string, z: number, seriesUid = series, studyUid = study) {
  return file(CT, uid, seriesUid, frameOfReference, [
    element("00200032", "DS", `0\\0\\${z}`), element("00200037", "DS", orientation), element("00280030", "DS", spacing),
    element("00280100", "US", 16), element("00280101", "US", 12), element("00280102", "US", 11), element("00280103", "US", 1),
    element("00281052", "DS", "-1000"), element("00281053", "DS", "2"),
    element("7fe00010", "OW", Buffer.concat([u16(0x0fff), u16(0x0100), u16(0x0000)])),
  ], studyUid);
}

function mask(frames: { uid?: string; z: number; x?: number }[], options: { uid?: string; reference?: string; sourceSeries?: string; sources?: string[]; type?: string } = {}) {
  const { uid = "1.2.3.9.1", reference = frameOfReference, sourceSeries = series, sources = frames.flatMap((value) => value.uid ?? []), type = "BINARY" } = options;
  return file(SEG, uid, "1.2.3.9", reference, [
    sequence("00081115", [element("0020000e", "UI", sourceSeries),
      sequence("0008114a", ...sources.map((uid) => [element("00081155", "UI", uid)]))]),
    element("00280008", "IS", String(frames.length)),
    element("00280100", "US", 1), element("00280101", "US", 1), element("00280102", "US", 0), element("00280103", "US", 0),
    element("00620001", "CS", type),
    sequence("00620002", [element("00620004", "US", 1), element("00620005", "LO", "Tumor")]),
    sequence("52009229", [
      sequence("00209116", [element("00200037", "DS", orientation)]),
      sequence("00289110", [element("00280030", "DS", spacing)]),
    ]),
    sequence("52009230", ...frames.map(({ uid, z, x = 0 }) => [
      ...(uid ? [sequence("00089124", [sequence("00082112", [element("00081155", "UI", uid)])])] : []),
      sequence("00209113", [element("00200032", "DS", `${x}\\0\\${z}`)]),
      sequence("0062000a", [element("0062000b", "US", 1)]),
    ])),
    // Two 1×3 binary frames start at bit 0 and bit 3 of the same byte.
    element("7fe00010", "OB", Buffer.from([0b101011])),
  ]);
}

const review = (files: { file: File; path: string }[], expectedStudy: string | null = null) =>
  reviewDicom(files, expectedStudy, new AbortController().signal);

it("sorts CT slices geometrically and decodes two SEG frames that share a byte", async () => {
  const first = ct("1.2.3.1.1", 0);
  const second = ct("1.2.3.1.2", 2);
  const result = await review([second, mask([{ uid: "1.2.3.1.2", z: 2 }, { uid: "1.2.3.1.1", z: 0 }]), first]);
  expect(result).toMatchObject({ ctCount: 2, maskCount: 1, matchedMasks: 1, issues: [] });
  const stack = result.series[0];
  expect(stack.slices.map(({ uid }) => uid)).toEqual(["1.2.3.1.1", "1.2.3.1.2"]);
  expect(await readOverlay(stack.overlays.get("1.2.3.1.1")![0])).toEqual(Uint8Array.of(1, 0, 1));
  expect(await readOverlay(stack.overlays.get("1.2.3.1.2")![0])).toEqual(Uint8Array.of(1, 1, 0));
  expect(ctValue(await readCtPixels(stack.slices[0]), stack.slices[0], 0)).toBe(-1002);
});

it("keeps independent series and studies usable when there are no masks", async () => {
  const files = [ct("1.2.3.1.1", 0), ct("1.2.3.4.1", 0, "1.2.3.4"), ct("1.2.4.1.1", 0, "1.2.4.1", "1.2.4")];
  const result = await review(files);
  expect(result.series.map(({ study, overlays }) => [study, overlays.size])).toEqual([["1.2.3", 0], ["1.2.3", 0], ["1.2.4", 0]]);
  const scoped = await review(files, study);
  expect(scoped.series).toHaveLength(2);
  expect(scoped.issues[0].reason).toContain("otro estudio");
});

it("preserves each valid mask and rejects incomplete, unrelated or duplicate references", async () => {
  const result = await review([
    ct("1.2.3.1.1", 0), ct("1.2.3.4.1", 2, "1.2.3.4"),
    mask([{ uid: "1.2.3.1.1", z: 0 }]),
    mask([{ uid: "1.2.3.1.1", z: 0 }], { uid: "1.2.3.9.2" }),
    mask([{ uid: "1.2.3.1.1", z: 0 }, { uid: "1.2.3.1.2", z: 2 }], { uid: "1.2.3.9.3" }),
    mask([{ uid: "1.2.3.4.1", z: 2 }], { uid: "1.2.3.9.4" }),
    mask([{ uid: "1.2.3.1.1", z: 0 }, { uid: "1.2.3.1.1", z: 0 }], { uid: "1.2.3.9.5" }),
  ]);
  expect(result.matchedMasks).toBe(2);
  expect(result.issues).toHaveLength(3);
  expect(result.series[0].overlays.get("1.2.3.1.1")).toHaveLength(2);
  expect(result.series[1].overlays.size).toBe(0);
});

it("limits legacy explicit-reference previews and rejects in-plane shifts or ambiguous geometric matches", async () => {
  const result = await review([
    ct("1.2.3.1.1", 0), ct("1.2.3.1.2", 2), ct("1.2.3.1.3", 2),
    mask([{ uid: "1.2.3.1.1", z: 0.4 }], { reference: "1.2.3.50" }),
    mask([{ uid: "1.2.3.1.1", z: 0.4, x: 0.2 }], { uid: "1.2.3.9.2", reference: "1.2.3.50" }),
    mask([{ uid: "1.2.3.1.1", z: 0.6 }], { uid: "1.2.3.9.3", reference: "1.2.3.50" }),
    mask([{ z: 2 }], { uid: "1.2.3.9.4" }),
  ]);
  expect(result).toMatchObject({ matchedMasks: 0, referenceOnlyMasks: 1 });
  expect(result.issues).toHaveLength(3);
  expect(result.series[0].overlays.get("1.2.3.1.1")?.[0].referenceOnly).toBe(true);
});

it("reports a mask without CT, an external file and an unsupported mask encoding", async () => {
  const result = await review([
    mask([{ uid: "1.2.3.1.1", z: 0 }]),
    { file: new File(["sidecar"], "mask.nii.gz"), path: "mask.nii.gz" },
    mask([{ uid: "1.2.3.1.1", z: 0 }], { type: "LABELMAP", uid: "1.2.3.9.2" }),
  ]);
  expect(result).toMatchObject({ maskCount: 2, matchedMasks: 0, series: [] });
  expect(result.issues).toHaveLength(3);
});

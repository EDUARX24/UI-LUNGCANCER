import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ctValue, readCtPixels, readOverlay, reviewDicom, type DicomReview, type ReviewSeries } from "../services/dicomReview";

const selectClass = "max-w-full rounded-lg border border-[#3f3f46] bg-[#121215] p-2 text-sm text-[#fafafa]";
const WINDOWS = {
  lung: { center: -600, width: 1500 },
  soft: { center: 40, width: 400 },
  bone: { center: 500, width: 2000 },
};
const overlayId = (overlay: { mask: { uid: string }; frame: { segment: { number: number } } }) =>
  `${overlay.mask.uid}:${overlay.frame.segment.number}`;

function SeriesViewer({ series }: { series: ReviewSeries }) {
  const [index, setIndex] = useState(0);
  const [windowName, setWindowName] = useState<keyof typeof WINDOWS>("lung");
  const [selectedMask, setSelectedMask] = useState("");
  const [opacity, setOpacity] = useState(0.45);
  const [result, setResult] = useState<{
    request: object;
    image?: ImageData;
    warning?: string;
  }>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const slice = series.slices[index];
  const window = WINDOWS[windowName];

  const masks = useMemo(() => {
    const choices = new Map<string, { label: string; firstSlice: number; referenceOnly: boolean }>();
    const files = new Map<string, number>();
    series.slices.forEach(({ uid }, index) => {
      for (const overlay of series.overlays.get(uid) ?? []) {
        const id = overlayId(overlay);
        if (!files.has(overlay.mask.uid)) files.set(overlay.mask.uid, files.size + 1);
        if (!choices.has(id)) {
          choices.set(id, {
            label: `Máscara ${files.get(overlay.mask.uid)} · ${overlay.frame.segment.label} (${overlay.frame.segment.number})`,
            firstSlice: index, referenceOnly: overlay.referenceOnly,
          });
        }
      }
    });
    return choices;
  }, [series]);

  const frame = useMemo(
    () => series.overlays.get(slice.uid)?.find((overlay) => overlayId(overlay) === selectedMask),
    [selectedMask, series, slice.uid],
  );
  const request = useMemo(() => ({ slice, frame, window, opacity }), [slice, frame, window, opacity]);

  useEffect(() => {
    let active = true;
    async function drawSlice() {
      try {
        const pixels = await readCtPixels(request.slice);
        if (!active) return;
        let mask: Uint8Array | undefined;
        let warning: string | undefined;
        if (request.frame) {
          try { mask = await readOverlay(request.frame); }
          catch { warning = "No se pudo decodificar la máscara de este corte."; }
        }
        if (!active) return;
        const { columns, rows, inverted } = request.slice;
        const image = new ImageData(columns, rows);
        const low = request.window.center - request.window.width / 2;
        for (let i = 0; i < columns * rows; i++) {
          const value = (ctValue(pixels, request.slice, i) - low) * 255 / request.window.width;
          const clamped = Math.min(255, Math.max(0, value));
          const gray = inverted ? 255 - clamped : clamped;
          const alpha = mask && request.frame ? mask[i] / request.frame.mask.maximum * request.opacity : 0;
          const pixel = i * 4;
          image.data[pixel] = gray * (1 - alpha) + 255 * alpha;
          image.data[pixel + 1] = gray * (1 - alpha) + 143 * alpha;
          image.data[pixel + 2] = gray * (1 - alpha) + 24 * alpha;
          image.data[pixel + 3] = 255;
        }
        setResult({ request, image, warning });
      } catch {
        if (active) setResult({ request, warning: "No se pudo mostrar este corte de TC." });
      }
    }
    void drawSlice();
    return () => { active = false; };
  }, [request]);

  const current = result?.request === request ? result : undefined;
  useEffect(() => {
    if (current?.image) canvas.current?.getContext("2d")?.putImageData(current.image, 0, 0);
  }, [current]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="min-w-0 rounded-lg border border-[#27272a] bg-black p-2">
        {current?.image ? (
          <canvas
            ref={canvas}
            width={slice.columns}
            height={slice.rows}
            role="img"
            aria-label={`Corte ${index + 1} de TC${frame && !current.warning ? " con máscara" : ""}`}
            className="mx-auto block w-full max-w-[44rem]"
            style={{ aspectRatio: (slice.columns * slice.geometry.spacing[1]) / (slice.rows * slice.geometry.spacing[0]) }}
          />
        ) : (
          <p role="status" className="grid min-h-48 place-content-center text-sm">{current?.warning ?? "Leyendo corte…"}</p>
        )}
      </div>
      <div className="space-y-4">
        <div className="grid gap-2">
          <label htmlFor="dicom-slice" className="text-sm">Corte {index + 1} de {series.slices.length}</label>
          <input id="dicom-slice" type="range" min={1} max={series.slices.length} value={index + 1}
            disabled={series.slices.length < 2} onChange={(event) => setIndex(Number(event.target.value) - 1)} />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!index} onClick={() => setIndex(index - 1)}>Anterior</Button>
            <Button size="sm" variant="outline" disabled={index === series.slices.length - 1} onClick={() => setIndex(index + 1)}>Siguiente</Button>
          </div>
        </div>
        <label className="grid gap-1 text-sm">
          Ventana de TC
          <select className={selectClass} value={windowName} onChange={(event) => setWindowName(event.target.value as keyof typeof WINDOWS)}>
            <option value="lung">Pulmonar</option>
            <option value="soft">Tejidos blandos</option>
            <option value="bone">Ósea</option>
          </select>
        </label>
        {masks.size > 0 ? (
          <>
            <label className="grid gap-1 text-sm">
              Segmento
              <select className={selectClass} value={selectedMask} onChange={(event) => {
                const id = event.target.value;
                setSelectedMask(id);
                const choice = masks.get(id);
                if (choice && !series.overlays.get(slice.uid)?.some((overlay) => overlayId(overlay) === id)) setIndex(choice.firstSlice);
              }}>
                <option value="">Solo TC</option>
                {[...masks].map(([id, { label, referenceOnly }]) => (
                  <option key={id} value={id}>{label}{referenceOnly ? " · Geometría pendiente" : ""}</option>
                ))}
              </select>
            </label>
            {selectedMask && (
              <label className="grid gap-1 text-sm">
                Opacidad de máscara ({Math.round(opacity * 100)} %)
                <input type="range" min={0.1} max={1} step={0.05} value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} />
              </label>
            )}
            {selectedMask && !frame && <p role="status" className="text-xs text-[#a1a1aa]">Este corte no tiene un cuadro del segmento elegido.</p>}
            {masks.get(selectedMask)?.referenceOnly && (
              <Alert><AlertDescription>Vista orientativa por referencia al corte original. La geometría de la máscara requiere revisión antes de su uso clínico.</AlertDescription></Alert>
            )}
          </>
        ) : <p className="text-sm text-[#a1a1aa]">Sin máscaras vinculadas a esta serie.</p>}
        {current?.image && current.warning && <p role="alert" className="text-sm text-[#fca5a5]">{current.warning}</p>}
      </div>
    </div>
  );
}

export default function DicomLocalReview({ files, expectedStudy, onClose }: {
  files: { file: File; path: string }[]; expectedStudy: string | null; onClose: () => void;
}) {
  const [review, setReview] = useState<DicomReview>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void reviewDicom(files, expectedStudy, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setReview(result); },
      () => { if (!controller.signal.aborted) setError(true); },
    );
    return () => controller.abort();
  }, [files, expectedStudy]);

  const studies = [...new Set(review?.series.map((series) => series.study))];
  const series = review?.series[selected];
  return (
    <Card className="border-[#27272a] bg-[#0c0c0f]">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base">Vista previa local de TC y máscaras</CardTitle>
          <p className="mt-1 text-xs text-[#a1a1aa]">Revisión de los archivos seleccionados antes de la validación clínica.</p>
        </div>
        <Button variant="outline" size="sm" onClick={onClose}>Cerrar vista previa</Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <p role="alert">No se pudo analizar la selección DICOM.</p>}
        {!error && !review && <p role="status">Clasificando archivos y verificando referencias…</p>}
        {review && (
          <>
            <p role="status" className="text-sm">
              {review.ctCount} archivos de TC · {review.maskCount} archivos de segmentación · {review.matchedMasks} máscaras con geometría coincidente
              {review.referenceOnlyMasks > 0 && ` · ${review.referenceOnlyMasks} con geometría pendiente`}
            </p>
            {studies.length > 1 && <Alert><AlertDescription>La selección contiene {studies.length} estudios DICOM. Cada máscara se muestra en su estudio de origen.</AlertDescription></Alert>}
            {series ? (
              <>
                <label className="flex flex-wrap items-center gap-2 text-sm">
                  Serie de TC
                  <select className={selectClass} value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
                    {review.series.map((item, index) => (
                      <option key={item.id} value={index}>
                        Estudio {studies.indexOf(item.study) + 1} · Serie {item.slices[0].seriesNumber ?? index + 1} · {item.slices.length} cortes
                      </option>
                    ))}
                  </select>
                </label>
                <SeriesViewer key={series.id} series={series} />
              </>
            ) : <p className="text-sm text-[#a1a1aa]">No hay cortes de TC compatibles en la selección.</p>}
            {review.issues.length > 0 && (
              <details className="rounded-lg border border-[#3f3f46] p-3 text-sm">
                <summary className="cursor-pointer">{review.issues.length} archivos requieren revisión</summary>
                <ul className="mt-2 max-h-60 space-y-2 overflow-auto text-xs text-[#d4d4d8]">
                  {review.issues.map(({ path, reason }, index) => (
                    <li key={index} className="break-words"><strong>{path}</strong> · {reason}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

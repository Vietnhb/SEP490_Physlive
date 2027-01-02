import { useEffect, useRef, useState } from "react";
import { DropdownMenu } from "radix-ui";
import Icon from "../../../shared/ui/LearningIcon";
import type { SimulationWorkspaceModel } from "../hooks/useSimulationWorkspace";
import { downloadFile, runWorkbook, timelineCsv } from "../engine/exportData";
import { namedFields, type FieldNames } from "../model/sceneModel";
import { apiMessage } from "../../../shared/lib/apiError";
import { textOf } from "../../../shared/lib/textOf";
import { workbookBlob } from "../../../shared/lib/spreadsheet";
import { saveFile } from "../../../shared/lib/saveFile";

/** A file name from the simulation's description: lower-case ASCII words, never empty. */
function fileStem(text: unknown) {
  const words = textOf(text).normalize("NFD").replaceAll(/[̀-ͯ]/g, "").replaceAll(/[đĐ]/g, "d")
    .toLowerCase().replaceAll(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).slice(0, 6);
  return words.length ? "physlive-" + words.join("-") : "physlive";
}

/**
 * Exports what is on screen: the numbers as CSV, a summary with them as Excel, the whole run as JSON, or a page with the scene, its sliders, tables and
 * explanation that works offline (and prints to PDF). The workspace has no Radix Theme, so the menu is the unstyled primitive with its own styles.
 */
export default function SimulationExport({ preview, intent }: Readonly<Pick<SimulationWorkspaceModel, "preview"> & Pick<SimulationWorkspaceModel["explanation"], "intent">>) {
  /** How much of the offline page is solved, in words; empty while nothing is being made. */
  const [working, setWorking] = useState(""), [error, setError] = useState("");
  const making = useRef<AbortController>(null);
  useEffect(() => () => making.current?.abort(), []);
  const simulation = preview.simulation, timeline = preview.liveTimeline ?? simulation?.simulationSpec.solverTimeline;
  if (!simulation || !timeline) return null;
  const { solverFieldMeta, observables } = simulation.simulationSpec;
  const names = namedFields((solverFieldMeta ?? {}) as FieldNames, observables);
  // the session and the signature only mean something to the server
  const snapshot = () => ({ ...simulation, sessionId: undefined, stage: undefined, planSignature: undefined, presentation: preview.presentation,
    savedParameters: preview.runValues, validation: preview.validation, simulationSpec: { ...simulation.simulationSpec, solverTimeline: timeline } });
  const workbook = () => workbookBlob(runWorkbook({ description: simulation.description, timeline, names, validation: preview.validation,
    parameters: simulation.parameters, values: preview.runValues }));
  const stem = fileStem((simulation as { description?: unknown }).description);
  const offline = async () => {
    if (!preview.liveTimeline || !preview.presentation || !preview.validation) { setError("Mô phỏng chưa tính xong. Hãy thử lại sau vài giây."); return; }
    const controller = new AbortController();
    making.current = controller;
    setWorking("Đang chuẩn bị…"); setError("");
    try {
      const { offlinePage } = await import("../engine/offlinePage");
      const page = await offlinePage(simulation, intent, { timeline: preview.liveTimeline, presentation: preview.presentation, validation: preview.validation, parameters: preview.runValues },
        (done, all) => setWorking(all ? `Đang tính ${done}/${all}` : "Đang xuất…"), controller.signal);
      if (!controller.signal.aborted) downloadFile(stem + ".html", page, "text/html;charset=utf-8");
    } catch (cause) { if (!controller.signal.aborted) { controller.abort(); setError(apiMessage(cause, "Không xuất được trang này. Hãy thử lại.")); } }
    finally { setWorking(""); }
  };
  const item = "sim-export-menu__item";
  return <>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="sim-action" disabled={Boolean(working) || preview.recomputing} title="Tải mô phỏng và số liệu về máy">
          <Icon name="download" />{working || "Xuất"}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="sim-export-menu" align="end" sideOffset={6} collisionPadding={8}>
          <DropdownMenu.Item className={item} onSelect={() => downloadFile(stem + ".csv", timelineCsv(timeline, names), "text/csv;charset=utf-8")}>
            Số liệu theo thời gian (CSV)
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => saveFile(stem + ".xlsx", workbook())}>
            Tóm tắt và số liệu (Excel)
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => void offline()}>Trang dùng khi không có mạng (HTML, in ra PDF)</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => downloadFile(stem + ".json", JSON.stringify(snapshot(), null, 2), "application/json")}>
            Toàn bộ mô phỏng (JSON)
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
    {error && <span role="alert" className="simulation-error">{error}</span>}
  </>;
}

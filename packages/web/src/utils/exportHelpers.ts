import {
  exportProjectToIcs,
  exportTasksToCsv,
  type GanttProject,
} from "@onlygantt/core";

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(project: GanttProject, baseFileName: string): void {
  const csv = exportTasksToCsv(project.tasks);
  // Prepend UTF-8 BOM so Microsoft Excel detects Traditional Chinese cleanly
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8",
  });
  triggerDownload(
    blob,
    `${baseFileName.replace(/\.gantt\.json$/, "")}.csv`
  );
}

export function downloadIcs(
  project: GanttProject,
  baseFileName: string,
  milestonesOnly: boolean
): void {
  const ics = exportProjectToIcs(project, { milestonesOnly });
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const suffix = milestonesOnly ? "-milestones.ics" : "-schedule.ics";
  triggerDownload(
    blob,
    `${baseFileName.replace(/\.gantt\.json$/, "")}${suffix}`
  );
}

function inlineSvgCssVars(svgEl: SVGSVGElement): string {
  const styles = getComputedStyle(document.documentElement);
  const raw = new XMLSerializer().serializeToString(svgEl);
  const resolved = raw.replace(/var\((--[a-zA-Z0-9-]+)\)/g, (_, name: string) => {
    const val = styles.getPropertyValue(name).trim();
    return val || "#64748b";
  });
  const bg = styles.getPropertyValue("--surface").trim() || "#ffffff";
  // Inject explicit background rect if missing
  return resolved.replace(
    /(<svg[^>]*>)/,
    `$1<rect width="100%" height="100%" fill="${bg}" />`
  );
}

export function downloadGanttSvg(
  svgEl: SVGSVGElement | null,
  baseFileName: string
): void {
  if (!svgEl) return;
  const svgStr = inlineSvgCssVars(svgEl);
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  triggerDownload(
    blob,
    `${baseFileName.replace(/\.gantt\.json$/, "")}.svg`
  );
}

export function downloadGanttPng(
  svgEl: SVGSVGElement | null,
  baseFileName: string
): void {
  if (!svgEl) return;
  const svgStr = inlineSvgCssVars(svgEl);
  const w = Number(svgEl.getAttribute("width") || 1200);
  const h = Number(svgEl.getAttribute("height") || 600);
  const scale = 2;

  const img = new Image();
  const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((pngBlob) => {
        if (pngBlob) {
          triggerDownload(
            pngBlob,
            `${baseFileName.replace(/\.gantt\.json$/, "")}.png`
          );
        }
        URL.revokeObjectURL(url);
      }, "image/png");
    } else {
      URL.revokeObjectURL(url);
    }
  };
  img.src = url;
}

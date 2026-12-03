// SPDX-License-Identifier: Apache-2.0
import { apiFetch } from "@/lib/api";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const definitionId = url.searchParams.get("definitionId") ?? "order-flow";
  const version = url.searchParams.get("version") ?? "";
  const response = await apiFetch(
    `/workflow/definitions/${encodeURIComponent(definitionId)}/versions/${encodeURIComponent(version)}/bpmn`,
  );
  if (!response.ok) {
    return new Response("Không tải được BPMN.", {
      status: response.status,
    });
  }
  const xml = await response.text();
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "content-disposition": `attachment; filename="${definitionId}-v${version}.bpmn"`,
      "cache-control": "no-store",
    },
  });
}

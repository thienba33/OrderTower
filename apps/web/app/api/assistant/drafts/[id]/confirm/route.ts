// SPDX-License-Identifier: Apache-2.0
import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/api";

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Dữ liệu gửi lên không phải JSON." },
      { status: 400 },
    );
  }
  let response: Response;
  try {
    response = await apiFetch(
      `/assistant/drafts/${encodeURIComponent(params.id)}/confirm`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { message: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { message: "Không gọi được API." },
      { status: 502 },
    );
  }
  if (!response.ok) {
    let message = "Không thực hiện được, vui lòng thử lại sau.";
    try {
      const data = (await response.json()) as { message?: unknown };
      if (typeof data.message === "string") {
        message = data.message;
      }
    } catch {
      // Giữ message mặc định.
    }
    return NextResponse.json({ message }, { status: response.status });
  }
  return NextResponse.json(await response.json(), {
    status: response.status,
  });
}

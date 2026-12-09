// SPDX-License-Identifier: Apache-2.0
import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/api";

export async function POST(
  _request: Request,
  { params }: { params: { job: string } },
): Promise<NextResponse> {
  const { job } = params;
  let response: Response;
  try {
    response = await apiFetch(
      `/automation/jobs/${encodeURIComponent(job)}/run`,
      { method: "POST" },
    );
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    return NextResponse.json({ message: "Không gọi được API." }, { status: 502 });
  }
  if (!response.ok) {
    return NextResponse.json(
      { message: "Không thực hiện được, vui lòng thử lại sau." },
      { status: response.status },
    );
  }
  return NextResponse.json(await response.json(), { status: response.status });
}

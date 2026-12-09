// SPDX-License-Identifier: Apache-2.0
import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/api";

// Khôi phục hội thoại server-side khi reload. Quyền sở hữu do API kiểm tra
// theo token + user; route này không nhận userId từ client.
export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  let response: Response;
  try {
    response = await apiFetch(
      `/assistant/conversations/${encodeURIComponent(params.id)}`,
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
    return NextResponse.json(
      { message: "Không thực hiện được, vui lòng thử lại sau." },
      { status: response.status },
    );
  }
  return NextResponse.json(await response.json(), {
    status: response.status,
  });
}

// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import TicketQueueClient from "./ticket-queue-client";
import type { ApiTicket } from "./ticket-queue-types";

// Lấy toàn bộ ticket từ API rồi lọc ở client cho tab/tìm kiếm (giống
// màn Hàng đợi duyệt): màn này chỉ hiện ticket hủy/hoàn.
async function fetchTickets(): Promise<ApiTicket[]> {
  const response = await apiFetch("/tickets");
  if (!response.ok) {
    throw new ApiError(response.status, "Không thực hiện được, vui lòng thử lại sau.");
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new ApiError(response.status, "Không tải được dữ liệu, vui lòng thử lại sau.");
  }
  return data as ApiTicket[];
}

export default async function TicketQueuePage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  if (!canAccessScreen("/ticket-queue", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Hàng chờ duyệt ticket" />;
  }

  let tickets: ApiTicket[];
  try {
    tickets = await fetchTickets();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return (
        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-semibold text-gray-900">Hàng chờ duyệt ticket</h1>
          <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            Phiên đăng nhập đã hết hạn.{" "}
            <Link href="/api/auth/login" className="font-medium text-red-700 underline">
              Đăng nhập lại
            </Link>{" "}
            để xem hàng chờ duyệt ticket từ API.
          </p>
        </div>
      );
    }
    const message =
      error instanceof Error ? error.message : "Không tải được hàng chờ duyệt ticket.";
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold text-gray-900">Hàng chờ duyệt ticket</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Không tải được hàng chờ duyệt ticket: {message}
        </p>
      </div>
    );
  }

  return (
    <TicketQueueClient
      tickets={tickets}
      username={session.username}
      roles={session.roles}
    />
  );
}

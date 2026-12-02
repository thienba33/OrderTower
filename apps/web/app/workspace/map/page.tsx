// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { MapPin } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface OrderItem {
  id: string;
  state: string;
  address?: { province?: string; ward?: string } | null;
}

async function fetchOrders(): Promise<OrderItem[]> {
  try {
    const response = await apiFetch("/orders");
    if (!response.ok) {
      return [];
    }
    return (await response.json()) as OrderItem[];
  } catch {
    return [];
  }
}

export default async function MapPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/map", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Bản đồ" />;
  }
  const orders = await fetchOrders();
  const provinces = new Map<string, number>();
  const wards = new Map<string, number>();
  let unknown = 0;
  for (const order of orders) {
    const province = order.address?.province?.trim();
    if (!province) {
      unknown += 1;
      continue;
    }
    provinces.set(province, (provinces.get(province) ?? 0) + 1);
    const ward = order.address?.ward?.trim();
    if (ward) {
      wards.set(ward, (wards.get(ward) ?? 0) + 1);
    }
  }
  const rows = Array.from(provinces.entries()).sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] ?? 1;
  const topWards = Array.from(wards.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <MapPin size={20} className="text-red-700" aria-hidden="true" />
          Bản đồ phủ địa lý
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Tổng hợp đơn theo tỉnh/phường từ dữ liệu vận hành. Bản đồ nền tảng
          WebGIS/PostGIS là hạng mục mở rộng; trang này là góc nhìn phủ dịch vụ
          theo địa bàn.
        </p>
        <p className="text-xs text-gray-500">
          {orders.length} đơn · {provinces.size} tỉnh/thành · {unknown} đơn chưa
          xác định địa chỉ
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-gray-900">
            Phủ đơn theo tỉnh/thành
          </h2>
          <ul className="mt-3 space-y-2">
            {rows.length === 0 ? (
              <li className="text-sm text-gray-500">Chưa có dữ liệu địa chỉ.</li>
            ) : (
              rows.slice(0, 15).map(([province, count]) => (
                <li key={province}>
                  <div className="flex items-center justify-between text-xs text-gray-600">
                    <span className="font-medium text-gray-900">{province}</span>
                    <span>{count} đơn</span>
                  </div>
                  <div className="mt-1 h-2 rounded bg-slate-100">
                    <div
                      className="h-2 rounded bg-red-600"
                      style={{ width: `${Math.max(4, (count / max) * 100)}%` }}
                    />
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-gray-900">
            Phường/xã nổi bật
          </h2>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {topWards.length === 0 ? (
              <li className="py-3 text-gray-500">Chưa có dữ liệu phường/xã.</li>
            ) : (
              topWards.map(([ward, count]) => (
                <li key={ward} className="flex items-center justify-between py-2">
                  <span className="text-gray-700">{ward}</span>
                  <span className="text-xs font-medium text-gray-500">
                    {count} đơn
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}

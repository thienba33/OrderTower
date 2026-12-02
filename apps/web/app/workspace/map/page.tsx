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

interface TelemetryFeature {
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: { vehicleId: string; recordedAt: string };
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

async function fetchTelemetry(): Promise<TelemetryFeature[]> {
  try {
    const response = await apiFetch("/telemetry/map");
    if (!response.ok) {
      return [];
    }
    const data = (await response.json()) as {
      features?: TelemetryFeature[];
    };
    return data.features ?? [];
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
  const features = await fetchTelemetry();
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
  // Bounding box Việt Nam (xấp xỉ) để chiếu lat/lng lên SVG.
  const W = 620;
  const H = 720;
  const points = features
    .map((feature) => {
      const [lng, lat] = feature.geometry.coordinates;
      const x = ((lng - 102) / (110.5 - 102)) * W;
      const y = ((23.5 - lat) / (23.5 - 8.5)) * H;
      const ageMinutes = Math.max(
        0,
        (Date.now() - Date.parse(feature.properties.recordedAt)) / 60000,
      );
      const status =
        ageMinutes <= 5 ? "online" : ageMinutes <= 30 ? "stale" : "offline";
      return { feature, x, y, status, ageMinutes };
    })
    .filter(
      (point) =>
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        point.x >= 0 &&
        point.x <= W &&
        point.y >= 0 &&
        point.y <= H,
    );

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

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900">
            Bản đồ đội xe (telemetry)
          </h2>
          <span className="text-xs text-gray-500">
            {points.length}/{features.length} xe có toạ độ
          </span>
        </div>
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="Bản đồ vị trí đội xe"
            className="h-[520px] w-full"
          >
            <defs>
              <pattern
                id="grid"
                width="62"
                height="72"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 62 0 L 0 0 0 72"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect width={W} height={H} fill="url(#grid)" />
            {points.map(({ feature, x, y, status, ageMinutes }) => (
              <g key={feature.properties.vehicleId}>
                <circle
                  cx={x}
                  cy={y}
                  r={status === "online" ? 9 : 7}
                  fill={
                    status === "online"
                      ? "#dc2626"
                      : status === "stale"
                        ? "#f59e0b"
                        : "#94a3b8"
                  }
                  opacity="0.9"
                />
                <text
                  x={x + 12}
                  y={y + 4}
                  fontSize="11"
                  fill="#334155"
                  fontFamily="monospace"
                >
                  {feature.properties.vehicleId} · {Math.round(ageMinutes)}m
                </text>
              </g>
            ))}
          </svg>
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-gray-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-600" /> online
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> stale
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-400" /> offline
          </span>
          <span>Toạ độ lấy từ PostGIS telemetry mới nhất (geom Point 4326).</span>
        </div>
      </section>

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

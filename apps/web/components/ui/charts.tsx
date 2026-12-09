// SPDX-License-Identifier: Apache-2.0
// Bieu do SVG ve tay, khong them dependency. Component chi ve du lieu
// truyen vao, khong tu tinh toan so lieu nghiep vu. Mau theo token du an:
// nen #F8FAFC, the trang, chu #0F172A, nut chinh #0F172A, diem nhan do
// #EF4444, nhan trang thai dung nen mem xanh la va ho phach.

export const CHART_COLORS = {
  red: "#EF4444",
  redStrong: "#B91C1C",
  green: "#22C55E",
  greenStrong: "#15803D",
  amber: "#D97706",
  slate: "#64748B",
  faint: "#94A3B8",
  border: "#E2E8F0",
  track: "#F1F5F9",
  text: "#0F172A",
  muted: "#64748B",
} as const;

// So tien gon: 312400000 -> "312,4 tr đ"; 1500000000 -> "1,5 tỷ đ".
export function formatCompactVnd(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `${trimNumber(amount / 1_000_000_000)} tỷ đ`;
  }
  if (amount >= 1_000_000) {
    return `${trimNumber(amount / 1_000_000)} tr đ`;
  }
  return `${new Intl.NumberFormat("vi-VN").format(amount)} đ`;
}

function trimNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(
    value,
  );
}

// Duong nho tren the KPI: chi ve, khong co truc.
export function Sparkline({
  points,
  stroke = CHART_COLORS.red,
  width = 86,
  height = 30,
}: {
  points: number[];
  stroke?: string;
  width?: number;
  height?: number;
}) {
  if (points.length === 0) {
    return <span style={{ width, height }} className="inline-block" />;
  }
  if (points.length === 1) {
    return (
      <svg width={width} height={height} aria-hidden="true">
        <circle cx={width / 2} cy={height / 2} r={2.5} fill={stroke} />
      </svg>
    );
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const stepX = width / (points.length - 1);
  const coords = points.map((value, index) => {
    const x = index * stepX;
    const y = height - 3 - ((value - min) / span) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = coords.join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polygon points={area} fill={stroke} fillOpacity={0.1} />
      <polyline
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface RevenuePoint {
  label: string;
  revenue: number;
  orders: number;
}

function niceStep(rawStep: number): number {
  if (rawStep <= 0) {
    return 1;
  }
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  return Math.ceil(rawStep / magnitude) * magnitude;
}

// Bieu do doanh thu (vung do, truc trai) + so don (duong xam, truc phai).
// Hai truc rieng vi doanh thu (VND) va so don (don) khac don vi nhau.
export function RevenueChart({ points }: { points: RevenuePoint[] }) {
  const width = 640;
  const height = 240;
  const padLeft = 52;
  const padRight = 48;
  const padTop = 12;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxRevenue = Math.max(0, ...points.map((point) => point.revenue));
  const revenueStep = niceStep(maxRevenue / 4);
  const revenueMax = revenueStep * 4;
  const maxOrders = Math.max(0, ...points.map((point) => point.orders));
  const ordersMax = maxOrders === 0 ? 1 : Math.ceil(maxOrders / 5) * 5;

  const xAt = (index: number) =>
    points.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (index * plotW) / (points.length - 1);
  const yRevenue = (value: number) =>
    padTop + plotH - (value / revenueMax) * plotH;
  const yOrders = (value: number) =>
    padTop + plotH - (value / ordersMax) * plotH;

  const revenueLine = points
    .map((point, index) => `${xAt(index).toFixed(1)},${yRevenue(point.revenue).toFixed(1)}`)
    .join(" ");
  const ordersLine = points
    .map((point, index) => `${xAt(index).toFixed(1)},${yOrders(point.orders).toFixed(1)}`)
    .join(" ");
  const revenueArea = `${padLeft},${padTop + plotH} ${revenueLine} ${xAt(points.length - 1).toFixed(1)},${padTop + plotH}`;

  // Nhãn trục X: hiện tối đa 7 nhãn, cách đều nhau.
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));
  const gridlines = [0, 1, 2, 3, 4];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label="Biểu đồ doanh thu và số đơn theo ngày"
    >
      <defs>
        <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={CHART_COLORS.red} stopOpacity={0.26} />
          <stop offset="100%" stopColor={CHART_COLORS.red} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      {gridlines.map((line) => {
        const y = padTop + plotH - (line / 4) * plotH;
        return (
          <g key={line}>
            <line
              x1={padLeft}
              y1={y}
              x2={padLeft + plotW}
              y2={y}
              stroke={CHART_COLORS.border}
              strokeWidth={1}
            />
            <text
              x={padLeft - 8}
              y={y + 4}
              textAnchor="end"
              fontSize={11}
              fill={CHART_COLORS.muted}
            >
              {formatCompactVnd(line * revenueStep)}
            </text>
            <text
              x={padLeft + plotW + 8}
              y={y + 4}
              fontSize={11}
              fill={CHART_COLORS.muted}
            >
              {Math.round((line / 4) * ordersMax)}
            </text>
          </g>
        );
      })}
      <polygon points={revenueArea} fill="url(#revenueFill)" />
      <polyline
        points={revenueLine}
        fill="none"
        stroke={CHART_COLORS.red}
        strokeWidth={2.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <polyline
        points={ordersLine}
        fill="none"
        stroke={CHART_COLORS.slate}
        strokeWidth={2.4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.length <= 10 &&
        points.map((point, index) => (
          <circle
            key={point.label}
            cx={xAt(index)}
            cy={yRevenue(point.revenue)}
            r={3.5}
            fill="#ffffff"
            stroke={CHART_COLORS.red}
            strokeWidth={2}
          />
        ))}
      {points.map((point, index) =>
        index % labelEvery === 0 || index === points.length - 1 ? (
          <text
            key={point.label}
            x={xAt(index)}
            y={height - 8}
            textAnchor="middle"
            fontSize={11}
            fill={CHART_COLORS.muted}
          >
            {point.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

// Vong tron trang thai don: cac lat cat dung stroke-dasharray tren vong tron.
export function DonutChart({
  slices,
  size = 168,
  thickness = 17,
}: {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  let offset = 0;
  const gap = total > 0 ? 2 : 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-5">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        role="img"
        aria-label="Trạng thái đơn"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={CHART_COLORS.track}
          strokeWidth={thickness}
        />
        {total > 0 &&
          slices.map((slice) => {
            if (slice.value <= 0) {
              return null;
            }
            const fraction = slice.value / total;
            const length = fraction * circumference;
            const dash = `${Math.max(0, length - gap)} ${circumference - Math.max(0, length - gap)}`;
            const dashOffset = -offset;
            offset += length;
            return (
              <circle
                key={slice.label}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={thickness}
                strokeDasharray={dash}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${center} ${center})`}
              />
            );
          })}
        <text
          x={center}
          y={center - 4}
          textAnchor="middle"
          fontSize={22}
          fontWeight={700}
          fill={CHART_COLORS.text}
        >
          {total}
        </text>
        <text
          x={center}
          y={center + 16}
          textAnchor="middle"
          fontSize={12}
          fill={CHART_COLORS.muted}
        >
          đơn
        </text>
      </svg>
      <ul className="flex w-full min-w-0 flex-col gap-2">
        {slices.map((slice) => {
          const pct =
            total === 0 ? 0 : Math.round((slice.value / total) * 100);
          return (
            <li key={slice.label} className="flex items-center gap-2 text-sm">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
              />
              <span className="min-w-0 flex-1 truncate text-slate-700">
                {slice.label}
              </span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {slice.value}
              </span>
              <span className="w-9 text-right text-xs text-slate-500 tabular-nums">
                {pct}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface ChannelBarRow {
  label: string;
  count: number;
}

const RANK_COLORS = [
  CHART_COLORS.red,
  CHART_COLORS.slate,
  CHART_COLORS.green,
  CHART_COLORS.amber,
  CHART_COLORS.faint,
];

// Thanh ngang don theo kenh: dai theo ti le voi kenh nhieu don nhat.
export function ChannelBars({ rows }: { rows: ChannelBarRow[] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const max = Math.max(0, ...rows.map((row) => row.count));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row, index) => {
        const pct = total === 0 ? 0 : Math.round((row.count / total) * 100);
        const widthPct = max === 0 ? 0 : (row.count / max) * 100;
        return (
          <li key={row.label} className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-700">
                {row.label}
              </span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {row.count}
              </span>
              <span className="w-9 text-right text-xs text-slate-500 tabular-nums">
                {pct}%
              </span>
            </span>
            <span className="block h-[9px] w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: RANK_COLORS[index % RANK_COLORS.length],
                }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export interface RadarAxis {
  key: string;
  label: string;
  value: number;
  color: string;
}

// Radar 4 truc H-P-D-I (H tren, P phai, D duoi, I trai), diem 0-100.
export function RadarChart({ axes }: { axes: RadarAxis[] }) {
  const size = 220;
  const center = size / 2;
  const radius = 80;
  const vertex = (index: number, scale: number): [number, number] => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 2;
    return [
      center + Math.cos(angle) * radius * scale,
      center + Math.sin(angle) * radius * scale,
    ];
  };
  const polygonPoints = (scale: number): string =>
    axes
      .map((_, index) => {
        const [x, y] = vertex(index, scale);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  const dataPoints = axes
    .map((axis, index) => {
      const [x, y] = vertex(index, Math.max(0, Math.min(100, axis.value)) / 100);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const labelPosition = (index: number): { x: number; y: number; anchor: "start" | "middle" | "end" } => {
    if (index === 0) return { x: center, y: 14, anchor: "middle" };
    if (index === 1) return { x: size - 6, y: center + 4, anchor: "end" };
    if (index === 2) return { x: center, y: size - 8, anchor: "middle" };
    return { x: 6, y: center + 4, anchor: "start" };
  };

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="h-auto w-full max-w-[220px]"
      role="img"
      aria-label="Radar DX-Score H-P-D-I"
    >
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon
          key={scale}
          points={polygonPoints(scale)}
          fill="none"
          stroke={CHART_COLORS.border}
          strokeWidth={1}
        />
      ))}
      {axes.map((_, index) => {
        const [x, y] = vertex(index, 1);
        return (
          <line
            key={index}
            x1={center}
            y1={center}
            x2={x}
            y2={y}
            stroke={CHART_COLORS.border}
            strokeWidth={1}
          />
        );
      })}
      <polygon
        points={dataPoints}
        fill={CHART_COLORS.red}
        fillOpacity={0.18}
        stroke={CHART_COLORS.red}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      {axes.map((axis, index) => {
        const [x, y] = vertex(index, Math.max(0, Math.min(100, axis.value)) / 100);
        return (
          <circle
            key={axis.key}
            cx={x}
            cy={y}
            r={4}
            fill={axis.color}
            stroke="#ffffff"
            strokeWidth={1.5}
          />
        );
      })}
      {axes.map((axis, index) => {
        const pos = labelPosition(index);
        return (
          <text
            key={axis.key}
            x={pos.x}
            y={pos.y}
            textAnchor={pos.anchor}
            fontSize={12}
            fontWeight={600}
            fill={CHART_COLORS.muted}
          >
            {axis.key}
          </text>
        );
      })}
    </svg>
  );
}

export interface StockBarRow {
  name: string;
  stock: number;
  unit: string;
  status: "Hết hàng" | "Sắp hết";
}

// Thanh ton kho: dai theo ti le voi mat hang ton nhieu nhat trong danh sach.
export function StockBars({ rows }: { rows: StockBarRow[] }) {
  const max = Math.max(0, ...rows.map((row) => row.stock));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => {
        const widthPct = max === 0 ? 0 : (row.stock / max) * 100;
        const color =
          row.status === "Hết hàng" ? CHART_COLORS.red : CHART_COLORS.amber;
        return (
          <li key={row.name} className="flex flex-col gap-1.5">
            <span className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                {row.name}
              </span>
              <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                {row.stock} {row.unit}
              </span>
              <span
                className={`shrink-0 text-xs font-medium ${
                  row.status === "Hết hàng" ? "text-red-700" : "text-amber-800"
                }`}
              >
                {row.status}
              </span>
            </span>
            <span className="block h-[9px] w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <span
                className="block h-full rounded-full"
                style={{ width: `${widthPct}%`, backgroundColor: color }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

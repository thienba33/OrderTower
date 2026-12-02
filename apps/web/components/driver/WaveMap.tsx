// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

// 1 điểm trên bản đồ đợt giao: tọa độ đã lưu ở API lúc tách/xác nhận
// địa chỉ, màn này chỉ đọc, không geocode lại. position là thứ tự giao
// (0-based, hiện số position + 1 trên điểm). active = đơn đang giao,
// nổi bật hơn các điểm còn lại; delivered = đã giao xong.
export interface WaveMapPoint {
  orderId: string;
  position: number;
  latitude: number;
  longitude: number;
  active: boolean;
  delivered: boolean;
}

function markerHtml(point: WaveMapPoint, selected: boolean): string {
  const label = String(point.position + 1);
  const size = point.active ? 32 : 26;
  const background = point.delivered
    ? "#059669"
    : point.active
      ? "#0f172a"
      : "#ffffff";
  const color = point.delivered || point.active ? "#ffffff" : "#0f172a";
  const border = point.delivered || point.active ? "2px solid #ffffff" : "2px solid #0f172a";
  const shadow = selected
    ? "0 0 0 3px #f59e0b, 0 2px 6px rgba(0,0,0,0.35)"
    : "0 2px 6px rgba(0,0,0,0.35)";
  return (
    `<div style="display:flex;align-items:center;justify-content:center;` +
    `width:${size}px;height:${size}px;border-radius:9999px;` +
    `background:${background};color:${color};border:${border};` +
    `box-shadow:${shadow};font-size:12px;font-weight:700;line-height:1;">${label}</div>`
  );
}

// Bản đồ 1 đợt giao (không phải 1 bản đồ/đơn): Leaflet + tile
// OpenStreetMap, attribution "© OpenStreetMap contributors" hiện trên
// bản đồ (góc dưới phải, theo giấy phép ODbL) và nhắc lại ở dòng ghi
// chú bên dưới. Bấm 1 điểm thì gọi onSelect(orderId) để màn cha sáng
// dòng đơn đó trong danh sách. Leaflet chỉ import trong useEffect
// (chạy ở trình duyệt) nên trang vẫn render được ở server; nếu Leaflet
// hay tile không tải được (mất mạng) thì hiện thông báo rõ ràng thay
// vì vỡ giao diện, danh sách đơn bên dưới vẫn dùng được đầy đủ.
export function WaveMap({
  points,
  selectedOrderId,
  onSelect,
  heightClass = "h-72",
}: {
  points: WaveMapPoint[];
  selectedOrderId: string | null;
  onSelect: (orderId: string) => void;
  // Chiều cao dải bản đồ: màn tài xế dùng dải 132px thu gọn được, mặc
  // định giữ h-72 như trước.
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const markersRef = useRef<import("leaflet").LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [tileFailed, setTileFailed] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [noticeExpanded, setNoticeExpanded] = useState(false);
  const fittedRef = useRef<string>("");

  useEffect(() => {
    let cancelled = false;
    let tileErrors = 0;
    import("leaflet")
      .then((L) => {
        if (cancelled || containerRef.current === null) {
          return;
        }
        leafletRef.current = L;
        const map = L.map(containerRef.current, {
          zoomControl: true,
          attributionControl: true,
        });
        const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        });
        // Mất mạng thì tile lỗi hàng loạt: đủ 3 tile lỗi thì báo rõ là
        // không tải được nền bản đồ, thay vì để nền xám im lặng. Điểm
        // đánh dấu vẫn hiện trên nền xám, danh sách đơn không ảnh hưởng.
        tiles.on("tileerror", () => {
          tileErrors += 1;
          if (tileErrors >= 3) {
            setTileFailed(true);
          }
        });
        tiles.addTo(map);
        markersRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setMapError("Không tải được thư viện bản đồ (mất mạng). Danh sách đơn bên dưới vẫn dùng được bình thường.");
        }
      });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markersRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  // Đổi chiều cao dải bản đồ (thu gọn/mở rộng) thì Leaflet phải tính lại
  // kích thước, không thì tile lệch.
  useEffect(() => {
    mapRef.current?.invalidateSize();
  }, [heightClass]);

  // Vẽ lại điểm khi danh sách điểm hoặc đơn đang chọn đổi. Chỉ căn khung
  // khi tập điểm đổi (không căn lại mỗi lần bấm chọn, để bản đồ không
  // nhảy khi tài xế chỉ đang xem từng đơn).
  useEffect(() => {
    if (!mapReady) {
      return;
    }
    const L = leafletRef.current;
    const map = mapRef.current;
    const markers = markersRef.current;
    if (L === null || map === null || markers === null) {
      return;
    }
    markers.clearLayers();
    const valid = points.filter(
      (point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude),
    );
    for (const point of valid) {
      const marker = L.marker([point.latitude, point.longitude], {
        icon: L.divIcon({
          className: "",
          html: markerHtml(point, point.orderId === selectedOrderId),
          iconSize: [point.active ? 32 : 26, point.active ? 32 : 26],
          iconAnchor: [point.active ? 16 : 13, point.active ? 16 : 13],
        }),
      });
      marker.on("click", () => {
        onSelectRef.current(point.orderId);
      });
      marker.addTo(markers);
    }
    const signature = valid.map((point) => point.orderId).join(",");
    if (signature !== fittedRef.current) {
      fittedRef.current = signature;
      if (valid.length === 1) {
        map.setView([valid[0].latitude, valid[0].longitude], 15);
      } else if (valid.length > 1) {
        map.fitBounds(
          L.latLngBounds(valid.map((point) => [point.latitude, point.longitude] as [number, number])),
          { padding: [24, 24] },
        );
      }
    }
  }, [mapReady, points, selectedOrderId]);

  if (mapError !== null) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
        <p className="text-xs leading-relaxed text-amber-800">{mapError}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <style>{`.wave-map-container .leaflet-pane,.wave-map-container .leaflet-top,.wave-map-container .leaflet-bottom{z-index:10;}`}</style>
      <div
        ref={containerRef}
        className={`wave-map-container ${heightClass} w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100`}
        role="application"
        aria-label="Bản đồ đợt giao"
      />
      {tileFailed && !noticeDismissed && (
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-amber-700">
            {noticeExpanded
              ? "Không tải được nền bản đồ (mất mạng hoặc OpenStreetMap không trả tile). Các điểm đơn vẫn hiện trên bản đồ, danh sách đơn bên dưới vẫn dùng được bình thường."
              : "Không tải được nền bản đồ."}
          </p>
          <button
            type="button"
            onClick={() => setNoticeExpanded((prev) => !prev)}
            className="shrink-0 rounded-md border border-amber-200 bg-white px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
          >
            {noticeExpanded ? "Thu gọn" : "Chi tiết"}
          </button>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            className="shrink-0 rounded-md border border-amber-200 bg-white px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
          >
            Ẩn
          </button>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-slate-500">
        Bản đồ: &copy;{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          OpenStreetMap
        </a>{" "}
        contributors. Bấm 1 điểm để xem đơn đó trong danh sách.
      </p>
    </div>
  );
}

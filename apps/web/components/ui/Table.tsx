// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";

export type TableColumn<T> = {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  align?: "left" | "center" | "right";
  cellClassName?: string;
  headerClassName?: string;
};

export type TableProps<T> = {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  emptyText?: string;
  // Dat trong panel co tieu de rieng thi bo vien ngoai cua bang.
  bare?: boolean;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
};

const ALIGN_CLASS = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
} as const;

export function Table<T>({ columns, rows, rowKey, emptyText = "Không có dữ liệu", bare = false, onRowClick, rowClassName }: TableProps<T>) {
  return (
    <div className={bare ? "overflow-x-auto" : "overflow-x-auto rounded-lg border border-slate-200 bg-white"}>
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 bg-slate-50/70">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`h-11 whitespace-nowrap px-3 align-middle text-xs font-semibold text-slate-700 ${ALIGN_CLASS[column.align ?? "left"]} ${column.headerClassName ?? ""}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-sm text-slate-500">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr
                key={rowKey(row, index)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`border-t border-slate-200 ${onRowClick ? "cursor-pointer hover:bg-slate-50/60" : ""} ${rowClassName ? rowClassName(row) : ""}`}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`whitespace-nowrap px-3 py-3 ${ALIGN_CLASS[column.align ?? "left"]} ${column.cellClassName ?? ""}`}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

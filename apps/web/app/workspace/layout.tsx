// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";

// Khung Tầng 2: điều hướng H-P-D-I nằm ở sidebar; nội dung chỉ cần khoảng cách.
export default function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <div className="flex flex-col gap-4">{children}</div>;
}

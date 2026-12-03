// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";

// App workspace chỉ có Tầng 2; trang gốc luôn vào không gian H-P-D-I.
export default function HomePage(): never {
  redirect("/workspace");
}

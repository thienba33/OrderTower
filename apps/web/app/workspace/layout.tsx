// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import { WorkspaceSpaceNav } from "@/components/layout/WorkspaceSpaceNav";
import { workspaceHrefs } from "@/components/layout/workspace-spaces";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

// Khung điều hướng riêng của Tầng 2: chỉ H-P-D-I, tách khỏi menu OMS.
export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  const allowedHrefs = session
    ? workspaceHrefs().filter((href) => canAccessScreen(href, session.roles))
    : null;

  return (
    <div className="flex flex-col gap-4">
      <WorkspaceSpaceNav allowedHrefs={allowedHrefs} />
      {children}
    </div>
  );
}

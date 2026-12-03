// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { FormStudio } from "./form-studio";

interface FormDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  status: "draft" | "published";
  fields: {
    id: string;
    label: string;
    type: "text" | "textarea" | "number" | "date" | "select" | "checkbox";
    required: boolean;
    placeholder?: string;
    options?: string[];
  }[];
  updatedAt: string;
}

async function fetchForms(): Promise<FormDefinition[]> {
  try {
    const response = await apiFetch("/forms");
    if (!response.ok) {
      return [];
    }
    return (await response.json()) as FormDefinition[];
  } catch {
    return [];
  }
}

export default async function FormsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/forms", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Form designer" />;
  }
  const forms = await fetchForms();

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <FileSpreadsheet size={20} className="text-red-700" aria-hidden="true" />
          Form designer
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Tạo form động (text, số, ngày, select, checkbox), lưu draft, publish
          và gửi submission. Dữ liệu lưu trong `core.form_definitions` /
          `core.form_submissions`.
        </p>
      </header>
      <FormStudio initial={forms} />
    </div>
  );
}

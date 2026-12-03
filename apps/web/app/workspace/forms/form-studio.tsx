"use client";

// SPDX-License-Identifier: Apache-2.0
import { useMemo, useState } from "react";

type FieldType = "text" | "textarea" | "number" | "date" | "select" | "checkbox";

interface Field {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

interface FormDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  status: "draft" | "published";
  fields: Field[];
  updatedAt: string;
}

const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Textarea" },
  { value: "number", label: "Số" },
  { value: "date", label: "Ngày" },
  { value: "select", label: "Select" },
  { value: "checkbox", label: "Checkbox" },
];

function newField(index: number): Field {
  return {
    id: `field_${index + 1}`,
    label: `Trường ${index + 1}`,
    type: "text",
    required: false,
  };
}

export function FormStudio({ initial }: { initial: FormDefinition[] }) {
  const [forms, setForms] = useState(initial);
  const [selected, setSelected] = useState<FormDefinition | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<Field[]>([newField(0)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submitData, setSubmitData] = useState<Record<string, string | boolean>>(
    {},
  );

  const published = useMemo(
    () => forms.filter((form) => form.status === "published"),
    [forms],
  );

  function load(form: FormDefinition) {
    setSelected(form);
    setName(form.name);
    setDescription(form.description);
    setFields(form.fields.map((field) => ({ ...field })));
    setSubmitData({});
    setError(null);
    setMessage(null);
  }

  function reset() {
    setSelected(null);
    setName("");
    setDescription("");
    setFields([newField(0)]);
    setSubmitData({});
    setError(null);
    setMessage(null);
  }

  function updateField(index: number, patch: Partial<Field>) {
    setFields((current) =>
      current.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    );
  }

  async function save(): Promise<FormDefinition | null> {
    setBusy(true);
    setError(null);
    setMessage(null);
    const payload = { name, description, fields };
    try {
      const response = await fetch(
        selected ? `/api/forms/${encodeURIComponent(selected.id)}` : "/api/forms",
        {
          method: selected ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | FormDefinition
        | { message?: unknown }
        | null;
      if (!response.ok) {
        const message =
          data && typeof data === "object" && "message" in data
            ? (data as { message?: unknown }).message
            : undefined;
        setError(
          typeof message === "string"
            ? message
            : `Lưu form lỗi ${response.status}.`,
        );
        return null;
      }
      const form = data as FormDefinition;
      setSelected(form);
      setForms((current) => [
        form,
        ...current.filter((item) => item.id !== form.id),
      ]);
      setMessage(`Đã lưu ${form.id} v${form.version}.`);
      return form;
    } catch {
      setError("Không gọi được API forms.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    const form = selected ?? (await save());
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/forms/${encodeURIComponent(form.id)}/publish`,
        { method: "POST" },
      );
      const data = (await response.json().catch(() => null)) as
        | FormDefinition
        | null;
      if (!response.ok || !data) {
        setError(`Publish lỗi ${response.status}.`);
        return;
      }
      setSelected(data);
      setForms((current) => [
        data,
        ...current.filter((item) => item.id !== data.id),
      ]);
      setMessage(`Đã publish ${data.id} v${data.version}.`);
    } catch {
      setError("Không gọi được API publish.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const data: Record<string, unknown> = {};
    for (const field of selected.fields) {
      const value = submitData[field.id];
      if (field.type === "number") {
        data[field.id] =
          value === undefined || value === "" ? null : Number(value);
      } else if (field.type === "checkbox") {
        data[field.id] = value === true;
      } else {
        data[field.id] = value ?? "";
      }
    }
    try {
      const response = await fetch(
        `/api/forms/${encodeURIComponent(selected.id)}/submissions`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data }),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        id?: string;
        message?: unknown;
      } | null;
      if (!response.ok) {
        setError(
          typeof body?.message === "string"
            ? body.message
            : `Gửi form lỗi ${response.status}.`,
        );
        return;
      }
      setMessage(`Đã gửi ${body?.id ?? "submission"}.`);
      setSubmitData({});
    } catch {
      setError("Không gọi được API submit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <aside className="flex flex-col gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
        >
          + Form mới
        </button>
        <div className="rounded-xl border border-slate-200 bg-white p-2">
          <h2 className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Form ({forms.length})
          </h2>
          <ul className="divide-y divide-slate-100">
            {forms.map((form) => (
              <li key={form.id}>
                <button
                  type="button"
                  onClick={() => load(form)}
                  className={
                    selected?.id === form.id
                      ? "w-full rounded-md bg-slate-100 px-2 py-2 text-left"
                      : "w-full rounded-md px-2 py-2 text-left hover:bg-slate-50"
                  }
                >
                  <span className="block text-sm font-medium text-gray-900">
                    {form.name}
                  </span>
                  <span className="text-[11px] text-gray-500">
                    {form.id} · v{form.version} · {form.status}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="flex flex-col gap-4">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
              Tên form
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
              Mô tả
              <input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
          </div>

          <div className="mt-4 space-y-2">
            {fields.map((field, index) => (
              <div
                key={index}
                className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[1fr_120px_90px_1fr_auto]"
              >
                <input
                  value={field.label}
                  onChange={(event) =>
                    updateField(index, { label: event.target.value })
                  }
                  placeholder="Nhãn"
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                />
                <input
                  value={field.id}
                  onChange={(event) =>
                    updateField(index, { id: event.target.value })
                  }
                  placeholder="id"
                  className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
                <select
                  value={field.type}
                  onChange={(event) =>
                    updateField(index, {
                      type: event.target.value as FieldType,
                    })
                  }
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {FIELD_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
                {field.type === "select" ? (
                  <input
                    value={(field.options ?? []).join(",")}
                    onChange={(event) =>
                      updateField(index, {
                        options: event.target.value
                          .split(",")
                          .map((option) => option.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="option1,option2"
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1 text-[11px] text-gray-600">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(event) =>
                        updateField(index, { required: event.target.checked })
                      }
                    />
                    bắt buộc
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFields((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                    className="text-xs font-medium text-red-700"
                  >
                    xóa
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFields((current) => [...current, newField(current.length)])}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-gray-700"
            >
              + Thêm field
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Lưu draft
            </button>
            <button
              type="button"
              onClick={publish}
              disabled={busy}
              className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Publish
            </button>
          </div>
          {error ? (
            <p className="mt-2 text-xs text-red-700">{error}</p>
          ) : null}
          {message ? (
            <p className="mt-2 text-xs text-green-700">{message}</p>
          ) : null}
        </section>

        {selected?.status === "published" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-900">
              Điền form: {selected.name} v{selected.version}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {selected.fields.map((field) => (
                <label
                  key={field.id}
                  className="flex flex-col gap-1 text-xs font-medium text-gray-600"
                >
                  {field.label}
                  {field.required ? (
                    <span className="text-red-700">*</span>
                  ) : null}
                  {field.type === "textarea" ? (
                    <textarea
                      value={(submitData[field.id] as string) ?? ""}
                      onChange={(event) =>
                        setSubmitData((current) => ({
                          ...current,
                          [field.id]: event.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  ) : field.type === "select" ? (
                    <select
                      value={(submitData[field.id] as string) ?? ""}
                      onChange={(event) =>
                        setSubmitData((current) => ({
                          ...current,
                          [field.id]: event.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      <option value="">-- chọn --</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "checkbox" ? (
                    <input
                      type="checkbox"
                      checked={submitData[field.id] === true}
                      onChange={(event) =>
                        setSubmitData((current) => ({
                          ...current,
                          [field.id]: event.target.checked,
                        }))
                      }
                    />
                  ) : (
                    <input
                      type={field.type === "number" ? "number" : field.type}
                      value={(submitData[field.id] as string) ?? ""}
                      onChange={(event) =>
                        setSubmitData((current) => ({
                          ...current,
                          [field.id]: event.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  )}
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="mt-3 rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Gửi form
            </button>
          </section>
        ) : published.length > 0 ? (
          <p className="text-xs text-gray-500">
            Chọn một form đã publish ở danh sách bên trái để điền.
          </p>
        ) : null}
      </div>
    </div>
  );
}

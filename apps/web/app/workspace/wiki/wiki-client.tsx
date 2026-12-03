"use client";

// SPDX-License-Identifier: Apache-2.0
import { useMemo, useState } from "react";

export interface WikiArticle {
  id: string;
  title: string;
  tags: string[];
  summary: string;
  body: string;
}

export function WikiClient({ articles }: { articles: WikiArticle[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(articles[0]?.id ?? "");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return articles;
    }
    return articles.filter((article) =>
      [article.title, article.summary, article.tags.join(" "), article.body]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [articles, query]);
  const current =
    filtered.find((article) => article.id === selected) ?? filtered[0] ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <aside className="flex flex-col gap-3">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Tìm bài viết, tag..."
          aria-label="Tìm bài viết wiki"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <nav className="flex flex-col gap-1" aria-label="Danh sách bài viết">
          {filtered.length === 0 ? (
            <p className="text-sm text-gray-500">Không có bài phù hợp.</p>
          ) : (
            filtered.map((article) => (
              <button
                key={article.id}
                type="button"
                onClick={() => setSelected(article.id)}
                className={
                  article.id === current?.id
                    ? "rounded-md bg-slate-900 px-3 py-2 text-left text-sm font-medium text-white"
                    : "rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                }
              >
                {article.title}
                <span className="mt-1 block text-[11px] font-normal opacity-70">
                  {article.tags.join(" · ")}
                </span>
              </button>
            ))
          )}
        </nav>
      </aside>
      <article className="rounded-xl border border-slate-200 bg-white p-5">
        {current ? (
          <>
            <h2 className="text-lg font-semibold text-gray-900">
              {current.title}
            </h2>
            <p className="mt-1 text-sm text-gray-600">{current.summary}</p>
            <div className="mt-4 space-y-3 text-sm leading-6 text-gray-700">
              {current.body.split(/\n\n+/).map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-gray-500">Chọn một bài viết.</p>
        )}
      </article>
    </div>
  );
}

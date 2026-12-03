// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';

interface DurationMetric {
  count: number;
  sumSeconds: number;
}

interface SummaryMetric {
  count: number;
  sum: number;
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

@Injectable()
export class MetricsService {
  private readonly requests = new Map<string, number>();
  private readonly durations = new Map<string, DurationMetric>();
  private readonly assistantRequests = new Map<string, number>();
  private readonly assistantToolCalls = new Map<string, number>();
  private readonly assistantToolErrors = new Map<string, number>();
  private readonly assistantAiUsage = new Map<string, Map<string, number>>();
  private readonly assistantAiFailures = new Map<string, number>();
  private assistantRequestDuration: DurationMetric = {
    count: 0,
    sumSeconds: 0,
  };
  private assistantAiRounds: SummaryMetric = { count: 0, sum: 0 };
  private assistantToolCount: SummaryMetric = { count: 0, sum: 0 };
  private assistantRateLimited = 0;
  private inFlight = 0;

  startRequest(): void {
    this.inFlight += 1;
  }

  finishRequest(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
  }

  recordRequest(
    method: string,
    route: string,
    status: number,
    durationMs: number,
  ): void {
    const requestKey = `${method}|${route}|${status}`;
    this.requests.set(requestKey, (this.requests.get(requestKey) ?? 0) + 1);
    const durationKey = `${method}|${route}`;
    const current = this.durations.get(durationKey) ?? {
      count: 0,
      sumSeconds: 0,
    };
    current.count += 1;
    current.sumSeconds += Math.max(0, durationMs) / 1000;
    this.durations.set(durationKey, current);
  }

  recordAssistantRequest(
    mode: string,
    toolCount: number,
    durationMs: number,
  ): void {
    this.assistantRequests.set(
      mode,
      (this.assistantRequests.get(mode) ?? 0) + 1,
    );
    this.assistantRequestDuration.count += 1;
    this.assistantRequestDuration.sumSeconds +=
      Math.max(0, durationMs) / 1000;
    this.assistantToolCount.count += 1;
    this.assistantToolCount.sum += Math.max(0, toolCount);
  }

  recordAssistantTool(tool: string): void {
    this.assistantToolCalls.set(
      tool,
      (this.assistantToolCalls.get(tool) ?? 0) + 1,
    );
  }

  recordAssistantToolError(tool: string): void {
    this.assistantToolErrors.set(
      tool,
      (this.assistantToolErrors.get(tool) ?? 0) + 1,
    );
  }

  recordAssistantAiUsage(
    provider: string,
    usage: {
      promptTokens: number;
      completionTokens: number;
      neurons: number;
    },
  ): void {
    const providerKey = provider.trim() || 'unknown';
    let byKind = this.assistantAiUsage.get(providerKey);
    if (!byKind) {
      byKind = new Map<string, number>();
      this.assistantAiUsage.set(providerKey, byKind);
    }
    for (const [kind, value] of [
      ['prompt_tokens', usage.promptTokens],
      ['completion_tokens', usage.completionTokens],
      ['neurons', usage.neurons],
    ] as const) {
      byKind.set(kind, (byKind.get(kind) ?? 0) + Math.max(0, value));
    }
  }

  recordAssistantAiRound(rounds: number): void {
    this.assistantAiRounds.count += 1;
    this.assistantAiRounds.sum += Math.max(0, rounds);
  }

  recordAssistantAiFailure(reason: string): void {
    this.assistantAiFailures.set(
      reason,
      (this.assistantAiFailures.get(reason) ?? 0) + 1,
    );
  }

  recordAssistantRateLimited(): void {
    this.assistantRateLimited += 1;
  }

  render(): string {
    const lines: string[] = [
      '# HELP http_requests_total Tổng số request HTTP.',
      '# TYPE http_requests_total counter',
    ];
    const requestRows = [...this.requests.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [key, count] of requestRows) {
      const [method, route, status] = key.split('|');
      lines.push(
        `http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${escapeLabel(status)}"} ${count}`,
      );
    }

    lines.push(
      '# HELP http_request_duration_seconds Thời lượng request HTTP.',
      '# TYPE http_request_duration_seconds summary',
    );
    const durationRows = [...this.durations.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [key, metric] of durationRows) {
      const [method, route] = key.split('|');
      const labels = `method="${escapeLabel(method)}",route="${escapeLabel(route)}"`;
      lines.push(
        `http_request_duration_seconds_sum{${labels}} ${metric.sumSeconds.toFixed(6)}`,
        `http_request_duration_seconds_count{${labels}} ${metric.count}`,
      );
    }

    lines.push(
      '# HELP assistant_requests_total Số request assistant theo mode.',
      '# TYPE assistant_requests_total counter',
    );
    for (const [mode, count] of [...this.assistantRequests.entries()].sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      lines.push(
        `assistant_requests_total{mode="${escapeLabel(mode)}"} ${count}`,
      );
    }
    lines.push(
      '# HELP assistant_rate_limited_total Số request bị rate limit.',
      '# TYPE assistant_rate_limited_total counter',
      `assistant_rate_limited_total ${this.assistantRateLimited}`,
      '# HELP assistant_request_duration_seconds Thời lượng request assistant.',
      '# TYPE assistant_request_duration_seconds summary',
      `assistant_request_duration_seconds_sum ${this.assistantRequestDuration.sumSeconds.toFixed(6)}`,
      `assistant_request_duration_seconds_count ${this.assistantRequestDuration.count}`,
      '# HELP assistant_tool_count Số tool gọi trong mỗi request.',
      '# TYPE assistant_tool_count summary',
      `assistant_tool_count_sum ${this.assistantToolCount.sum}`,
      `assistant_tool_count_count ${this.assistantToolCount.count}`,
      '# HELP assistant_tool_calls_total Số lần gọi từng tool.',
      '# TYPE assistant_tool_calls_total counter',
    );
    for (const [tool, count] of [...this.assistantToolCalls.entries()].sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      lines.push(
        `assistant_tool_calls_total{tool="${escapeLabel(tool)}"} ${count}`,
      );
    }
    lines.push(
      '# HELP assistant_tool_errors_total Số lỗi args/unknown tool.',
      '# TYPE assistant_tool_errors_total counter',
    );
    for (const [tool, count] of [...this.assistantToolErrors.entries()].sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      lines.push(
        `assistant_tool_errors_total{tool="${escapeLabel(tool)}"} ${count}`,
      );
    }
    lines.push(
      '# HELP assistant_ai_usage_total Token/neuron đã dùng.',
      '# TYPE assistant_ai_usage_total counter',
    );
    for (const [provider, byKind] of [
      ...this.assistantAiUsage.entries(),
    ].sort(([a], [b]) => a.localeCompare(b))) {
      for (const [kind, value] of [...byKind.entries()].sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        lines.push(
          `assistant_ai_usage_total{provider="${escapeLabel(
            provider,
          )}",kind="${escapeLabel(kind)}"} ${value}`,
        );
      }
    }
    lines.push(
      '# HELP assistant_ai_rounds Số vòng model mỗi request.',
      '# TYPE assistant_ai_rounds summary',
      `assistant_ai_rounds_sum ${this.assistantAiRounds.sum}`,
      `assistant_ai_rounds_count ${this.assistantAiRounds.count}`,
      '# HELP assistant_ai_failures_total Số lần AI fallback theo lý do.',
      '# TYPE assistant_ai_failures_total counter',
    );
    for (const [reason, count] of [...this.assistantAiFailures.entries()].sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      lines.push(
        `assistant_ai_failures_total{reason="${escapeLabel(reason)}"} ${count}`,
      );
    }

    lines.push(
      '# HELP http_requests_in_flight Số request đang xử lý.',
      '# TYPE http_requests_in_flight gauge',
      `http_requests_in_flight ${this.inFlight}`,
      '# HELP app_info Thông tin ứng dụng.',
      '# TYPE app_info gauge',
      `app_info{name="ordertower-api",version="${escapeLabel(process.env.npm_package_version ?? '0.1.0')}"} 1`,
      '',
    );
    return lines.join('\n');
  }
}

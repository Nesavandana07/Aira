import type { AuthSession, AuthUser, Task, TaskPriority } from '../types/app';

export interface OtpRequestResponse {
  email: string;
  provider: string;
  delivered?: string;
  expiresAt: string;
  message: string;
  dev_otp?: string;
  devCode?: string;
  devMagicToken?: string;
}

export interface HealthInfo {
  ok: boolean;
  emailDelivery?: string;
  smtpConfigured?: boolean;
  debugOtp?: boolean;
  llmConfigured?: boolean;
  llmProvider?: string;
}

export interface ChatApiResponse {
  reply: string;
  emotion?: 'happy' | 'thinking' | 'encouraging' | 'alert' | 'calm';
  gesture?: 'idle_float' | 'wave' | 'point' | 'nod' | 'listen_tilt' | 'celebrate';
  provider: string;
  created_task?: Task | null;
  task: Task | null;
}

class AiraApiClient {
  private baseUrl: string;

  constructor(baseUrl = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  setBaseUrl(url: string) {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  private async request<T>(
    path: string,
    options: RequestInit = {},
    token?: string
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.detail || `Request failed (${res.status})`);
    }
    return res.json() as Promise<T>;
  }

  async health(): Promise<boolean> {
    try {
      await this.request('/health');
      return true;
    } catch {
      return false;
    }
  }

  async healthInfo(): Promise<HealthInfo | null> {
    try {
      return await this.request<HealthInfo>('/health');
    } catch {
      return null;
    }
  }

  chat(
    token: string,
    message: string,
    history: Array<{ role: string; text: string }>
  ): Promise<ChatApiResponse> {
    return this.request<ChatApiResponse>(
      '/api/chat',
      { method: 'POST', body: JSON.stringify({ message, history }) },
      token
    );
  }

  requestOtp(email: string): Promise<OtpRequestResponse> {
    return this.request<OtpRequestResponse>('/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async verifyOtp(email: string, code: string, deviceLabel: string): Promise<AuthSession> {
    const data = await this.request<{
      accessToken: string;
      expiresAt: string;
      user: AuthUser;
    }>('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, code, deviceLabel }),
    });
    return {
      accessToken: data.accessToken,
      expiresAt: data.expiresAt,
      user: data.user,
      mode: 'remote',
    };
  }

  async verifyMagic(token: string, deviceLabel: string): Promise<AuthSession> {
    const data = await this.request<{
      accessToken: string;
      expiresAt: string;
      user: AuthUser;
    }>('/auth/verify-magic', {
      method: 'POST',
      body: JSON.stringify({ token, deviceLabel }),
    });
    return {
      accessToken: data.accessToken,
      expiresAt: data.expiresAt,
      user: data.user,
      mode: 'remote',
    };
  }

  getMe(token: string): Promise<AuthUser> {
    return this.request<AuthUser>('/auth/me', {}, token);
  }

  logout(token: string): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>('/auth/logout', { method: 'POST' }, token);
  }

  listTasks(token: string): Promise<{ tasks: Task[] }> {
    return this.request<{ tasks: Task[] }>('/tasks', {}, token);
  }

  createTask(
    token: string,
    payload: { title: string; notes?: string; dueAt?: string | null; priority?: TaskPriority }
  ): Promise<{ task: Task }> {
    return this.request<{ task: Task }>(
      '/tasks',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  }

  createTaskNatural(token: string, text: string): Promise<{ task: Task; parser: string }> {
    return this.request<{ task: Task; parser: string }>(
      '/tasks/natural',
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    );
  }

  updateTask(
    token: string,
    id: string,
    patch: Partial<Pick<Task, 'title' | 'notes' | 'dueAt' | 'status' | 'priority'>>
  ): Promise<{ task: Task }> {
    return this.request<{ task: Task }>(
      `/tasks/${id}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      token
    );
  }

  completeTask(token: string, id: string): Promise<{ task: Task }> {
    return this.request<{ task: Task }>(`/tasks/${id}/complete`, { method: 'POST' }, token);
  }

  snoozeTask(token: string, id: string, minutes: number): Promise<{ task: Task }> {
    return this.request<{ task: Task }>(
      `/tasks/${id}/snooze`,
      { method: 'POST', body: JSON.stringify({ minutes }) },
      token
    );
  }

  deleteTask(token: string, id: string): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>(`/tasks/${id}`, { method: 'DELETE' }, token);
  }

  rolloverMissed(token: string): Promise<{ rolledOver: number }> {
    return this.request<{ rolledOver: number }>('/scheduler/rollover', { method: 'POST' }, token);
  }
}

export const apiClient = new AiraApiClient();

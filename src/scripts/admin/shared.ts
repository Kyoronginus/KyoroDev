export type StatusState = 'idle' | 'ok' | 'error';

export type AdminContext = {
  isDev: boolean;
  setStatus: (msg: string, state?: StatusState) => void;
  refreshGitStatus: (suggestedMessage?: string) => Promise<void>;
  onDirtyChange?: () => void;
  notify?: (msg: string, state?: StatusState) => void;
};

export interface MediaAsset {
  name: string;
  url: string;
  kind: 'image' | 'video' | 'audio';
  size: number;
  mtime?: number;
  deletable?: boolean;
  source?: string;
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    /^\/(?!\/)/.test(trimmed) ||
    /^https?:\/\//i.test(trimmed) ||
    /^blob:/i.test(trimmed)
  );
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function suggestFallbackSlug(prefix = 'post', dateStr?: string): string {
  const cleanDate = (dateStr || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
  return `${prefix}-${cleanDate || Date.now().toString(36)}`;
}

export interface ReadTimeMetrics {
  minutes: number;
  label: string;
  words: number;
  chars: number;
  cjkChars: number;
}

export function estimateReadTime(markdown: string): ReadTimeMetrics {
  // Strip fenced code blocks (count lightly), inline HTML tags, and markdown punctuation
  const stripped = String(markdown || '')
    .replace(/```[\s\S]*?```/g, (block) => {
      const codeLines = block.split('\n').slice(1, -1).join(' ');
      return ` ${codeLines.slice(0, Math.ceil(codeLines.length * 0.45))} `;
    })
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~|-]+/g, ' ');

  const cjkMatches = stripped.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/g);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;

  const nonCjk = stripped.replace(
    /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/g,
    ' '
  );
  const latinWords = nonCjk
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;

  const chars = String(markdown || '').replace(/\s+/g, '').length;
  const minutesRaw = cjkChars / 500 + latinWords / 200;
  const minutes = Math.max(1, Math.round(minutesRaw));

  return {
    minutes,
    label: `${minutes} min`,
    words: latinWords,
    chars,
    cjkChars,
  };
}

export function splitCommaList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function splitLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function splitParagraphs(value: string): string[] {
  return value
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function apiJson<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(url, options);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function uploadBinaryAsset(
  endpoint: string,
  file: File,
  slugPrefix = ''
): Promise<MediaAsset> {
  const filename = file.name || `upload-${Date.now()}.png`;
  const query = new URLSearchParams({ filename });
  if (slugPrefix) query.set('slug', slugPrefix);

  const res = await fetch(`${endpoint}?${query.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to upload ${filename}`);
  }
  return data as MediaAsset;
}

export function moveArrayItem<T>(items: T[], fromIndex: number, delta: number): boolean {
  const toIndex = fromIndex + delta;
  if (fromIndex < 0 || toIndex < 0 || toIndex >= items.length) return false;
  const [moved] = items.splice(fromIndex, 1);
  items.splice(toIndex, 0, moved);
  return true;
}

export function bindDragReorder<T>(
  container: HTMLElement | null,
  itemSelector: string,
  getItems: () => T[],
  getId: (item: T) => string,
  onReorder: (nextItems: T[]) => void
): void {
  if (!container || container.dataset.dragBound === '1') return;
  container.dataset.dragBound = '1';

  let draggedEl: HTMLElement | null = null;

  container.addEventListener('dragstart', (e) => {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>(itemSelector) : null;
    if (!target) return;
    draggedEl = target;
    target.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', target.dataset.dragId || '');
    }
  });

  container.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (!draggedEl) return;

    const overTarget = e.target instanceof Element ? e.target.closest<HTMLElement>(itemSelector) : null;
    if (!overTarget || overTarget === draggedEl) return;

    const rect = overTarget.getBoundingClientRect();
    const isAfter = (e.clientY - rect.top) / Math.max(rect.height, 1) > 0.5;
    if (isAfter) {
      overTarget.after(draggedEl);
    } else {
      overTarget.before(draggedEl);
    }
  });

  container.addEventListener('dragend', () => {
    if (!draggedEl) return;
    draggedEl.classList.remove('is-dragging');
    draggedEl = null;

    const currentItems = getItems();
    const byId = new Map(currentItems.map((item) => [getId(item), item]));
    const domOrder = Array.from(container.querySelectorAll<HTMLElement>(itemSelector))
      .map((el) => el.dataset.dragId || '')
      .filter(Boolean);

    const reordered: T[] = [];
    for (const id of domOrder) {
      const hit = byId.get(id);
      if (hit) {
        reordered.push(hit);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      reordered.push(leftover);
    }
    onReorder(reordered);
  });
}

export function bindFileDropTarget(
  target: HTMLElement | null,
  onFiles: (files: FileList) => void,
  onActive?: (active: boolean) => void
): void {
  if (!target || target.dataset.dropBound === '1') return;
  target.dataset.dropBound = '1';
  let depth = 0;

  target.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    depth++;
    target.classList.add('is-drop-active');
    onActive?.(true);
  });

  target.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });

  target.addEventListener('dragleave', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) {
      target.classList.remove('is-drop-active');
      onActive?.(false);
    }
  });

  target.addEventListener('drop', (e) => {
    const files = e.dataTransfer?.files;
    if (!files || !files.length) return;
    e.preventDefault();
    depth = 0;
    target.classList.remove('is-drop-active');
    onActive?.(false);
    onFiles(files);
  });
}

// localStorage может быть недоступен (приватный режим, запрет cookie) — тогда просто работаем без сохранений.

export function localGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function localSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // хранилище недоступно — прогресс не сохранится, но игра продолжит работать
  }
}

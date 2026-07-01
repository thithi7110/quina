// ログイン機能は無いため、ブラウザごとに匿名のユーザーID/クライアントIDを払い出して localStorage に保持する。

function getOrCreate(key: string): string {
  if (typeof window === "undefined") return "";
  let v = window.localStorage.getItem(key);
  if (!v) {
    v = `${key}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, v);
  }
  return v;
}

// いいねの主体となる安定したユーザーID。
export function getUserId(): string {
  return getOrCreate("quina-user-id");
}

// 閲覧者数カウント用のクライアントID（タブ識別）。
export function getClientId(): string {
  return getOrCreate("quina-client-id");
}

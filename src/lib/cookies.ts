export const LAST_ROOM_COOKIE_NAME = "sotro_last_room_id";
const ONE_YEAR_SECONDS = 31536000;

export function setLastRoomCookie(roomId: string): void {
  if (typeof document === "undefined" || !roomId) return;
  document.cookie = `${LAST_ROOM_COOKIE_NAME}=${encodeURIComponent(roomId)}; path=/; max-age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
}

export function clearLastRoomCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${LAST_ROOM_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
}

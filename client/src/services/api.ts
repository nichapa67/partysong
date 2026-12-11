const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
  return data as T;
}

export const partyApi = {
  createRoom(hostName: string, isFairQueue: boolean) {
    return request<{
      roomCode: string;
      hostSecret: string;
      participant: { id: string; nickname: string; isHost: boolean };
    }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ hostName, isFairQueue }),
    });
  },

  joinRoom(code: string, nickname: string) {
    return request<{
      roomCode: string;
      participant: { id: string; nickname: string; isHost: boolean };
    }>(`/api/rooms/${code.trim().toUpperCase()}/join`, {
      method: 'POST',
      body: JSON.stringify({ nickname }),
    });
  },

  getRoomState(code: string) {
    return request<any>(`/api/rooms/${code.trim().toUpperCase()}`);
  },

  searchYoutube(query: string) {
    return request<any[]>(`/api/youtube/search?q=${encodeURIComponent(query)}`);
  },
};
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export interface RoomInfo {
  participantCount: number;
  hasPasscode: boolean;
}

/** The link is wrong or has expired, as opposed to the server being unreachable. */
export class RoomGone extends Error {}

export async function createRoom(): Promise<{ roomId: string; senderKey: string; shareUrl: string }> {
  const response = await fetch(`${API_URL}/create-room`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ maxReceivers: 1 }),
  });
  if (response.status === 429) throw new Error('Too many links at once. Wait a minute and try again.');
  if (!response.ok) throw new Error('Beam is full right now. Try again in a minute.');
  return response.json();
}

export async function getRoom(roomId: string): Promise<RoomInfo> {
  const response = await fetch(`${API_URL}/room/${encodeURIComponent(roomId)}`);
  if (response.status === 404 || response.status === 400) throw new RoomGone();
  if (!response.ok) throw new Error('unavailable');
  return response.json();
}

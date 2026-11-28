import type { Response } from 'express';

const clients = new Set<Response>();

export function addSseClient(res: Response): void {
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

export function broadcastEvent(eventName: string, data: unknown): void {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    try {
      client.write(payload);
    } catch {
      clients.delete(client);
    }
  }
}

export function broadcastDataUpdate(reason = 'updated'): void {
  broadcastEvent('data-updated', { reason, ts: Date.now() });
}

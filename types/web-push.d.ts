// web-push 4 no trae tipos: solo lo que usa TrakRoad (lib/push.ts y el script de claves).
declare module "web-push" {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
  export type Opciones = {
    TTL?: number;
    timeout?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
  };
  export function sendNotification(s: PushSubscription, payload: string, opciones?: Opciones): Promise<{ statusCode: number }>;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export class WebPushError extends Error {
    statusCode: number;
  }
}

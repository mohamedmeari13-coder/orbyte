import { EventEmitter } from "node:events";
import type { Logger } from "./logger";

/**
 * Live updates for staff screens: stock levels, new and paid orders, till sales and repair
 * changes. One API process uses an in-memory emitter; several processes share events through
 * Redis publish/subscribe (REDIS_URL), so a sale at one till updates every admin screen.
 */
export type StoreEvent =
  | { type: "stock.changed"; variantIds: string[]; warehouseIds: string[] }
  | { type: "order.created" | "order.paid" | "order.updated"; orderId: string; number: string }
  | { type: "pos.sale"; saleId: string; number: string; branchId: string; totalMinor: number }
  | { type: "repair.updated"; ticketId: string; number: string; status: string }
  | { type: "stock.low"; variantId: string; warehouseId: string; available: number };

export interface EventBus {
  publish(event: StoreEvent): void;
  subscribe(listener: (event: StoreEvent) => void): () => void;
  close(): Promise<void>;
}

export function memoryBus(): EventBus {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(500);
  return {
    publish(event) {
      emitter.emit("event", event);
    },
    subscribe(listener) {
      emitter.on("event", listener);
      return () => emitter.off("event", listener);
    },
    async close() {
      emitter.removeAllListeners();
    },
  };
}

export async function redisBus(redisUrl: string, logger: Logger): Promise<EventBus> {
  const { Redis } = await import("ioredis");
  const pub = new Redis(redisUrl, { maxRetriesPerRequest: 2 });
  const sub = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const local = memoryBus();
  const CHANNEL = "orbyte:events";
  await sub.subscribe(CHANNEL);
  sub.on("message", (_channel, message) => {
    try {
      local.publish(JSON.parse(message) as StoreEvent);
    } catch (err) {
      logger.warn({ err }, "bad event on the bus");
    }
  });
  return {
    publish(event) {
      void pub.publish(CHANNEL, JSON.stringify(event)).catch((err) => logger.warn({ err }, "event publish failed"));
    },
    subscribe: local.subscribe,
    async close() {
      await local.close();
      sub.disconnect();
      pub.disconnect();
    },
  };
}

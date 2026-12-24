import { xdr, rpc } from "@stellar/stellar-sdk";
import { getRpcServer } from "./stellar";
import { getMaxEventLedger, upsertEvents, updateVaultLedger } from "./db/queries";
import type { NewIndexedEvent } from "./db/schema";

const MAX_EVENTS_PER_SYNC = 100;

export interface SyncResult {
  vaultId: string;
  eventsInserted: number;
  latestLedger: number;
}

export async function syncVaultEvents(vaultId: string): Promise<SyncResult> {
  const server = getRpcServer();
  const startLedger = await getMaxEventLedger(vaultId);

  const response = await server.getEvents({
    startLedger: startLedger > 0 ? startLedger : 1,
    filters: [
      {
        type: "contract",
        contractIds: [vaultId],
      },
    ],
    limit: MAX_EVENTS_PER_SYNC,
  });

  if (!response.events || response.events.length === 0) {
    return {
      vaultId,
      eventsInserted: 0,
      latestLedger: startLedger,
    };
  }

  const newEvents: NewIndexedEvent[] = response.events.map((event) => ({
    id: event.id,
    vaultId,
    ledger: event.ledger,
    ledgerClosedAt: event.ledgerClosedAt,
    txHash: event.txHash,
    eventType: parseEventType(event),
    payloadJson: {
      topic: event.topic.map((t: xdr.ScVal) => t.toXDR("base64")),
      value: event.value.toXDR("base64"),
    },
  }));

  await upsertEvents(newEvents);

  const latestLedger = Math.max(
    ...newEvents.map((e) => e.ledger),
    startLedger,
  );
  await updateVaultLedger(vaultId, latestLedger);

  return {
    vaultId,
    eventsInserted: newEvents.length,
    latestLedger,
  };
}

function parseEventType(event: rpc.Api.EventResponse): string {
  if (event.topic.length === 0) return "unknown";
  try {
    const topicVal = event.topic[0]!;
    if (topicVal.type === "scvSymbol") {
      return topicVal.sym.toString();
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

import { randomUUID } from "node:crypto";
import { sameValues } from "./csv";
import { RequestError } from "./http";
import { portals, type PortalId } from "./portals";
import { looksLikeSecret } from "./privacy";
import { readData, updateData, type Receipt } from "./store";

function findReceipt(receipts: Receipt[], portal: PortalId, values: Record<string, string>) {
  const key = portals[portal].primary;
  return receipts.find((entry) => entry.portal === portal && entry.values[key] === values[key]);
}

export async function getExisting(portal: PortalId, values: Record<string, string>) {
  return findReceipt((await readData()).receipts, portal, values);
}

export function saveReceipt(portal: PortalId, values: Record<string, string>, allowUpdate = false) {
  if (Object.values(values).some(looksLikeSecret)) throw new RequestError(400, "Potential credential in submission.");
  return updateData((data) => {
    const existing = findReceipt(data.receipts, portal, values);
    if (existing) {
      if (!sameValues(existing.values, values)) {
        if (!allowUpdate) throw new RequestError(409, "A record with this identifier already has different details.");
        existing.values = values;
        existing.createdAt = new Date().toISOString();
        return { id: existing.id, duplicate: false, updated: true };
      }
      return { id: existing.id, duplicate: true, updated: false };
    }
    const id = randomUUID();
    data.receipts.push({ id, portal, values, createdAt: new Date().toISOString() });
    return { id, duplicate: false, updated: false };
  });
}

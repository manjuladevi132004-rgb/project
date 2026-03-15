import {
  addDoc,
  collection,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";
import { db } from "../firebase";

const PAIRING_COLLECTIONS = ["pairingPins", "pairingpins"] as const;
type PairingCollectionName = (typeof PAIRING_COLLECTIONS)[number];
export interface PairingPinRecord {
  code: string;
  pinDocId: string;
  collectionName: PairingCollectionName;
}

interface PairingPinDoc {
  id: string
  collectionName: PairingCollectionName
  deviceId: string
  code: string
  paired?: boolean
  expiresAt?: number
  createdAtMs?: number
}

export async function generatePin(deviceId: string): Promise<string> {
  const created = await createPairingPin(deviceId);
  return created?.code ?? "ERROR";
}

export async function createPairingPin(deviceId: string): Promise<PairingPinRecord | null> {
  const pin = Math.floor(1000 + Math.random() * 9000).toString();
  const payload = {
    deviceId,
    code: pin,
    createdAt: serverTimestamp(),
    createdAtMs: Date.now(),
    expiresAt: Date.now() + 5 * 60 * 1000,
    paired: false
  };

  let lastError: unknown = null;
  for (const collectionName of PAIRING_COLLECTIONS) {
    try {
      const ref = await addDoc(collection(db, collectionName), payload);
      return { code: pin, pinDocId: ref.id, collectionName };
    } catch (err) {
      lastError = err;
      console.error(`generatePin failed for ${collectionName}`, err);
    }
  }

  console.error("generatePin failed for all pairing collections", lastError);
  return null;
}

export async function linkElderlyToDevice(
  elderlyId: string,
  deviceId: string,
  caretakerId: string
): Promise<void> {
  const elderlyRef = doc(db, "elderlies", elderlyId)
  const elderlySnap = await getDoc(elderlyRef)

  if (elderlySnap.exists()) {
    await updateDoc(elderlyRef, {
      caretakerId,
      pairedDeviceId: deviceId,
      pairedAt: serverTimestamp()
    })
  } else {
    await setDoc(elderlyRef, {
      caretakerId,
      pairedDeviceId: deviceId,
      createdAt: serverTimestamp(),
      pairedAt: serverTimestamp()
    })
  }
}

function getCreatedTime(data: any): number {
  if (typeof data?.createdAtMs === "number") return data.createdAtMs;
  if (data?.createdAt && typeof data.createdAt.toMillis === "function") {
    return data.createdAt.toMillis();
  }
  return 0;
}

export async function validatePin(
  code: string
): Promise<{ pinDocId: string; deviceId: string; collectionName: PairingCollectionName } | null> {
  try {
    const docsByCollection = await Promise.all(
      PAIRING_COLLECTIONS.map(async (collectionName) => {
        try {
          const q = query(collection(db, collectionName), where("code", "==", code));
          const snap = await getDocs(q);
          return snap.docs.map((d) => {
            const data = d.data() as any

            const result: PairingPinDoc = {
              id: d.id,
              collectionName,
              deviceId: data.deviceId || "",
              code: data.code || "",
              paired: data.paired ?? false,
              expiresAt: data.expiresAt,
              createdAtMs: data.createdAtMs
            }

            return result
          })
        } catch (err) {
          console.error(`validatePin query failed for ${collectionName}`, err);
          return [];
        }
      })
    );

    const now = Date.now();
    const allowedClockSkewMs = 10 * 60 * 1000;
    const candidates: PairingPinDoc[] = docsByCollection
      .flat()
      .filter(d => typeof d.deviceId === "string" && d.deviceId.length > 0)
      .filter(d => d.paired !== true)
      .filter(d => typeof d.expiresAt !== "number" || d.expiresAt + allowedClockSkewMs >= now)
      .sort((a,b)=>getCreatedTime(b)-getCreatedTime(a));

    if (candidates.length === 0) return null;

    return {
      pinDocId: candidates[0].id,
      deviceId: candidates[0].deviceId as string,
      collectionName: candidates[0].collectionName as PairingCollectionName
    };
  } catch (err) {
    console.error("validatePin failed", err);
    return null;
  }
}

export async function markPinAsPaired(
  pinDocId: string,
  collectionName: PairingCollectionName,
  pairedElderlyId?: string,
  extras?: Record<string, unknown>
): Promise<void> {
  await updateDoc(doc(db, collectionName, pinDocId), {
    paired: true,
    pairedAt: serverTimestamp(),
    ...(pairedElderlyId ? { pairedElderlyId } : {}),
    ...(extras || {})
  });
}

export async function requestEmergencyViaPairing(_deviceId: string, elderlyId: string): Promise<boolean> {
  try {
    const q = query(
      collection(db, "pairingpins"),
      where("pairedElderlyId", "==", elderlyId),
      where("paired", "==", true)
    );
    const snap = await getDocs(q);
    const docs = snap.docs
      .map(d => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
      .sort((a: any, b: any) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0));

    if (docs.length === 0) {
      console.log("No paired caretaker found");
      return false;
    }

    const targetDoc = docs[0] as any;
    const targetDocId = targetDoc.id as string;

    let caretakerId =
      typeof targetDoc.caretakerId === "string" && targetDoc.caretakerId.length > 0
        ? targetDoc.caretakerId
        : "";

    if (!caretakerId) {
      try {
        const elderlySnap = await getDoc(doc(db, "elderlies", elderlyId));
        const elderlyData = elderlySnap.exists() ? (elderlySnap.data() as any) : null;
        if (elderlyData && typeof elderlyData.caretakerId === "string") {
          caretakerId = elderlyData.caretakerId;
        }
      } catch (err) {
        console.error("Failed to resolve caretakerId from elderlies", err);
      }
    }

    const emergencyPayload = {
      userId: elderlyId,
      caretakerId,
      message: "Emergency help needed",
      timestamp: Date.now(),
      status: "pending"
    };

    await addDoc(collection(db, "emergencies"), emergencyPayload);
    console.log(`Emergency created from pairing docId: ${targetDocId}`);

    return true;
  } catch (err) {
    console.error("requestEmergencyViaPairing failed", err);
    return false;
  }
}

export function listenForEmergencyPairingRequests(
  onRequest: (payload: { collectionName: PairingCollectionName; docId: string; elderlyId: string }) => void
) {
  const unsubs = PAIRING_COLLECTIONS.map((collectionName) => {
    const q = query(collection(db, collectionName), where("emergencyRequested", "==", true));
    return onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach(change => {
        if (change.type !== "added" && change.type !== "modified") return;
        const data = change.doc.data() as any;
        const elderlyId = typeof data.emergencyElderlyId === "string" ? data.emergencyElderlyId : "";
        if (!elderlyId) return;
        onRequest({ collectionName, docId: change.doc.id, elderlyId });
      });
    });
  });

  return () => {
    unsubs.forEach(u => u());
  };
}

export async function clearEmergencyPairingRequest(
  collectionName: PairingCollectionName,
  docId: string
): Promise<void> {
  await updateDoc(doc(db, collectionName, docId), {
    emergencyRequested: false,
    emergencyHandledAt: serverTimestamp()
  });
}

export async function syncPairedPayloadForElderly(
  elderlyId: string,
  payload: Record<string, unknown>
): Promise<void> {
  for (const collectionName of PAIRING_COLLECTIONS) {
    try {
      const q = query(
        collection(db, collectionName),
        where("pairedElderlyId", "==", elderlyId),
        where("paired", "==", true)
      );
      const snap = await getDocs(q);
      await Promise.all(
        snap.docs.map(d =>
          updateDoc(doc(db, collectionName, d.id), payload)
        )
      );
    } catch (err) {
      console.error(`syncPairedPayloadForElderly failed for ${collectionName}`, err);
    }
  }
}

export function listenForPairing(deviceId: string, onPaired: () => void) {
  const unsubs = PAIRING_COLLECTIONS.map((collectionName) => {
    const q = query(
      collection(db, collectionName),
      where("deviceId", "==", deviceId),
      where("paired", "==", true)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        if (!snapshot.empty) onPaired();
      },
      (err) => {
        console.error(`listenForPairing failed for ${collectionName}`, err);
      }
    );
  });

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function listenForPairingPinDocument(
  pinDocId: string,
  collectionName: PairingCollectionName,
  onChanged: (data: DocumentData | undefined) => void
) {
  return onSnapshot(
    doc(db, collectionName, pinDocId),
    (snapshot) => onChanged(snapshot.exists() ? snapshot.data() : undefined),
    (err) => {
      console.error(`listenForPairingPinDocument failed for ${collectionName}/${pinDocId}`, err);
    }
  );
}

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

export async function logActivity(params: {
  uid: string;
  userName: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'activity'), {
      at: new Date().toISOString(),
      uid: params.uid,
      userName: params.userName.slice(0, 100),
      action: params.action.slice(0, 60),
      entity: params.entity.slice(0, 40),
      entityId: params.entityId.slice(0, 128),
      summary: params.summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Activity logging should never crash primary user workflows
    console.warn('Activity log skipped:', err);
  }
}

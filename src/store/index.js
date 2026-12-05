import { FileStore } from "./file.js";
import { FirestoreStore } from "./firestore.js";

export function createStore(config) {
  if (config.store === "firestore") {
    return new FirestoreStore({
      namespace: config.namespace,
      credentials: config.firebase.credentials,
      credentialsB64: config.firebase.credentialsB64,
      projectId: config.firebase.projectId,
    });
  }
  return new FileStore({ dir: config.dataDir });
}

export { FileStore, FirestoreStore };

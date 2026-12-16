import { MongoClient, type Db, type Document, type Collection } from "mongodb";

// One MongoClient per server instance, cached on globalThis so that hot
// reloads (dev) and warm serverless invocations (Vercel) reuse it. Spec §5.2.
const cache = globalThis as unknown as {
  _mongoClientPromise?: Promise<MongoClient>;
};

function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  if (!cache._mongoClientPromise) {
    cache._mongoClientPromise = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    })
      .connect()
      .catch((err) => {
        // Don't cache a failed connection; the next request retries.
        cache._mongoClientPromise = undefined;
        throw err;
      });
  }
  return cache._mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getClient();
  return client.db(process.env.MONGODB_DB || "talkitthrough");
}

export async function getCollection<T extends Document>(
  name: string,
): Promise<Collection<T>> {
  return (await getDb()).collection<T>(name);
}

/** Closes the cached client (scripts and tests, so Node can exit). */
export async function closeDb(): Promise<void> {
  const p = cache._mongoClientPromise;
  cache._mongoClientPromise = undefined;
  if (p) await (await p).close();
}

export async function pingDb(): Promise<boolean> {
  try {
    await (await getDb()).command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

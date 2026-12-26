// Creates all MongoDB indexes. Safe to run again (createIndex is idempotent).
// Usage: npm run db:indexes   (reads .env.local)
import { MongoClient, type IndexDescription } from "mongodb";

// Content collections are purged by a TTL index on purgeAfter (spec §8.3).
const CONTENT_COLLECTIONS = [
  "privateEntries",
  "privateSummaries",
  "sharedViews",
  "optionSets",
  "plans",
  "ideaOverlaps",
];

// Private content is always read by session + author (§8.1); one summary per author.
const EXTRA: Record<string, IndexDescription[]> = {
  privateEntries: [{ key: { sessionId: 1, authorId: 1, kind: 1 } }],
  privateSummaries: [{ key: { sessionId: 1, authorId: 1 }, unique: true }],
  sharedViews: [{ key: { sessionId: 1 }, unique: true, name: "one_shared_view_per_session" }],
  optionSets: [{ key: { sessionId: 1 }, unique: true, name: "one_option_set_per_session" }],
  plans: [{ key: { sessionId: 1 }, unique: true, name: "one_plan_per_session" }],
  ideaOverlaps: [{ key: { sessionId: 1 }, unique: true, name: "one_idea_overlap_per_session" }],
};

const INDEXES: Record<string, IndexDescription[]> = {
  // Auth (spec §6.4)
  couples: [{ key: { code: 1 }, unique: true }],
  users: [
    { key: { username: 1 }, unique: true },
    { key: { coupleId: 1 } },
    // People can log in with their name (§6.1.9), so no two may match, ignoring case.
    // Same collation as NAME_COLLATION in lib/auth.ts.
    {
      key: { displayLabel: 1 },
      name: "one_account_per_name",
      unique: true,
      collation: { locale: "en", strength: 2 },
      partialFilterExpression: { displayLabel: { $exists: true } },
    },
  ],
  authSessions: [
    { key: { tokenHash: 1 }, unique: true },
    { key: { userId: 1 } },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
  ],
  loginAttempts: [{ key: { username: 1 }, unique: true }],
  // Private About-me notes (T4), one per user.
  aboutMe: [{ key: { userId: 1 }, unique: true }],

  // Sessions (spec §7.4)
  sessions: [
    { key: { coupleId: 1, state: 1 } },
    // Only one open (not closed/cancelled) session per couple (§7.1).
    {
      key: { coupleId: 1 },
      name: "one_open_session_per_couple",
      unique: true,
      partialFilterExpression: { open: true },
    },
  ],

  // Research events, no content (spec §11). llmUsage / llmPace are keyed by _id (§9.2).
  events: [{ key: { sessionId: 1 } }, { key: { at: 1 } }, { key: { event: 1, at: 1 } }],
  // Micro-survey answers (spec §11): one per partner per session; kept for research, no TTL.
  surveys: [{ key: { sessionId: 1, role: 1 }, unique: true, name: "one_survey_per_partner" }, { key: { at: 1 } }],

  ...Object.fromEntries(
    CONTENT_COLLECTIONS.map((name) => [
      name,
      [
        { key: { sessionId: 1 } },
        { key: { purgeAfter: 1 }, expireAfterSeconds: 0 },
        ...(EXTRA[name] ?? []),
      ],
    ]),
  ),
};

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Copy .env.example to .env.local first.");
    process.exit(1);
  }
  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(process.env.MONGODB_DB || "talkitthrough");
    for (const [collection, indexes] of Object.entries(INDEXES)) {
      const names = await db.collection(collection).createIndexes(indexes);
      console.log(`${collection}: ${names.join(", ")}`);
    }
    console.log("Indexes ready.");
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("Failed to create indexes:", err instanceof Error ? err.message : err);
  process.exit(1);
});

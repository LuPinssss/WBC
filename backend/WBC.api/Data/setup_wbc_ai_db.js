// Run inside mongosh: load("setup_wbc_ai_db.js")
const dbName = "wbc_ai_db";
const aiDb = db.getSiblingDB(dbName);

const collections = [
  "ai_cell_recommendations",
  "ai_cache",
  "ai_bi_insights",
  "ai_audit_logs"
];

collections.forEach((name) => {
  if (!aiDb.getCollectionNames().includes(name)) {
    aiDb.createCollection(name);
  }
});

// Indexes for query speed and TTL cache expiration
aiDb.ai_cell_recommendations.createIndex({ prisonerId: 1, createdAt: -1 });
aiDb.ai_cache.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
aiDb.ai_bi_insights.createIndex({ reportType: 1, generatedAt: -1 });

print("Initialized database:", dbName);
printjson(aiDb.getCollectionNames());
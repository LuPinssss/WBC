using System.Text.Json;
using MongoDB.Bson;
using MongoDB.Driver;

namespace WBC.api.Services.AI;

public sealed class MongoAiRepository
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly IMongoDatabase? _database;
    private readonly object _lock = new();
    private DateTime _circuitOpenUntilUtc = DateTime.MinValue;
    private bool _indexesEnsured;

    public MongoAiRepository(IConfiguration config)
    {
        var connStr = config["MongoDb:ConnectionString"];
        var dbName = string.IsNullOrWhiteSpace(config["MongoDb:DatabaseName"])
            ? "wbc_ai_db"
            : config["MongoDb:DatabaseName"]!.Trim();

        if (!string.IsNullOrWhiteSpace(connStr))
        {
            var settings = MongoClientSettings.FromConnectionString(connStr.Trim());
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(2);
            settings.ConnectTimeout = TimeSpan.FromSeconds(2);
            var client = new MongoClient(settings);
            _database = client.GetDatabase(dbName);
        }
    }

    private bool IsAvailable()
    {
        if (_database == null) return false;
        lock (_lock)
        {
            return DateTime.UtcNow >= _circuitOpenUntilUtc;
        }
    }

    private void TripCircuit()
    {
        lock (_lock)
        {
            _circuitOpenUntilUtc = DateTime.UtcNow.AddSeconds(30);
        }
    }
        public async Task TrySaveBiInsightAsync(
        string insightType,
        string source,
        string model,
        string? fallbackReason,
        object payload,
        CancellationToken ct = default)
    {
        if (_database == null || !IsAvailable()) return;
        try
        {
            await EnsureIndexesAsync(ct);
            var col = _database.GetCollection<BsonDocument>("ai_bi_insights");
            var doc = new BsonDocument
            {
                ["insightType"] = insightType,
                ["source"] = source,
                ["model"] = model,
                ["fallbackReason"] = string.IsNullOrWhiteSpace(fallbackReason)
                    ? BsonNull.Value
                    : BsonValue.Create(fallbackReason),
                ["aggregateSnapshotJson"] = JsonSerializer.Serialize(payload, JsonOpts),
                ["createdAt"] = DateTime.UtcNow
            };
            await col.InsertOneAsync(doc, cancellationToken: ct);
        }
        catch
        {
            TripCircuit();
        }
    }

    private async Task EnsureIndexesAsync(CancellationToken ct)
    {
        if (_database == null || _indexesEnsured) return;

        var cacheCol = _database.GetCollection<BsonDocument>("ai_cache");
        var ttlIndex = new CreateIndexModel<BsonDocument>(
            Builders<BsonDocument>.IndexKeys.Ascending("expiresAt"),
            new CreateIndexOptions { ExpireAfter = TimeSpan.Zero });
        await cacheCol.Indexes.CreateOneAsync(ttlIndex, cancellationToken: ct);

        var recCol = _database.GetCollection<BsonDocument>("ai_cell_recommendations");
        var recIndex = new CreateIndexModel<BsonDocument>(
            Builders<BsonDocument>.IndexKeys.Descending("createdAt"));
        await recCol.Indexes.CreateOneAsync(recIndex, cancellationToken: ct);

        var biCol = _database.GetCollection<BsonDocument>("ai_bi_insights");
        var biIndex = new CreateIndexModel<BsonDocument>(
            Builders<BsonDocument>.IndexKeys.Descending("createdAt"));
        await biCol.Indexes.CreateOneAsync(biIndex, cancellationToken: ct);
        _indexesEnsured = true;
    }

    public async Task<List<RankedCellRecommendation>?> TryGetCachedAsync(string cacheKey, CancellationToken ct = default)
    {
        if (_database == null || !IsAvailable()) return null;
        try
        {
            await EnsureIndexesAsync(ct);
            var col = _database.GetCollection<BsonDocument>("ai_cache");
            var filter = Builders<BsonDocument>.Filter.And(
                Builders<BsonDocument>.Filter.Eq("_id", cacheKey),
                Builders<BsonDocument>.Filter.Gt("expiresAt", DateTime.UtcNow));

            var doc = await col.Find(filter).FirstOrDefaultAsync(ct);
            if (doc == null || !doc.Contains("recommendationsJson")) return null;

            var json = doc["recommendationsJson"].AsString;
            return JsonSerializer.Deserialize<List<RankedCellRecommendation>>(json, JsonOpts);
        }
        catch
        {
            TripCircuit();
            return null;
        }
    }

    public async Task TrySetCacheAsync(string cacheKey, List<RankedCellRecommendation> items, CancellationToken ct = default)
    {
        if (_database == null || !IsAvailable()) return;
        try
        {
            await EnsureIndexesAsync(ct);
            var col = _database.GetCollection<BsonDocument>("ai_cache");
            var doc = new BsonDocument
            {
                ["_id"] = cacheKey,
                ["expiresAt"] = DateTime.UtcNow.AddMinutes(3),
                ["recommendationsJson"] = JsonSerializer.Serialize(items, JsonOpts)
            };
            await col.ReplaceOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", cacheKey),
                doc,
                new ReplaceOptions { IsUpsert = true },
                ct);
        }
        catch
        {
            TripCircuit();
        }
    }

    public async Task TryLogRecommendationAsync(
        string recommendationId,
        string source,
        string? fallbackReason,
        AnonymizedPrisonerFact prisoner,
        int eligibleCount,
        List<RankedCellRecommendation> ranked,
        CancellationToken ct = default)
    {
        if (_database == null || !IsAvailable()) return;
        try
        {
            await EnsureIndexesAsync(ct);
            var col = _database.GetCollection<BsonDocument>("ai_cell_recommendations");
            var rankedArray = new BsonArray(ranked.Select(r => new BsonDocument
            {
                ["cellId"] = r.CellID,
                ["cellNumber"] = r.CellNumber,
                ["building"] = r.Building,
                ["block"] = r.Block,
                ["score"] = r.Score,
                ["reasons"] = new BsonArray(r.Reasons),
                ["warnings"] = new BsonArray(r.Warnings)
            }));

            var doc = new BsonDocument
            {
                ["recommendationId"] = recommendationId,
                ["source"] = source,
                ["fallbackReason"] = string.IsNullOrWhiteSpace(fallbackReason)
                    ? BsonNull.Value
                    : BsonValue.Create(fallbackReason),
                ["prisonerFact"] = new BsonDocument
                {
                    ["securityClassification"] = prisoner.SecurityClassification,
                    ["legalStatus"] = prisoner.LegalStatus,
                    ["prisonerCategory"] = prisoner.PrisonerCategory,
                    ["activeRestrictionCount"] = prisoner.ActiveRestrictionCount
                },
                ["eligibleCellCount"] = eligibleCount,
                ["rankedCells"] = rankedArray,
                ["outcome"] = BsonNull.Value,
                ["createdAt"] = DateTime.UtcNow
            };
            await col.InsertOneAsync(doc, cancellationToken: ct);
        }
        catch
        {
            TripCircuit();
        }
    }

    public async Task TryRecordOutcomeAsync(RecordRecommendationOutcomeRequest req, int? userId, CancellationToken ct = default)
    {
        if (_database == null || !IsAvailable()) return;
        try
        {
            await EnsureIndexesAsync(ct);
            var col = _database.GetCollection<BsonDocument>("ai_cell_recommendations");
            var update = Builders<BsonDocument>.Update.Set("outcome", new BsonDocument
            {
                ["status"] = req.Outcome,
                ["chosenCellId"] = req.ChosenCellID.HasValue ? BsonValue.Create(req.ChosenCellID.Value) : BsonNull.Value,
                ["notes"] = string.IsNullOrWhiteSpace(req.Notes) ? BsonNull.Value : BsonValue.Create(req.Notes),
                ["recordedByUserId"] = userId.HasValue ? BsonValue.Create(userId.Value) : BsonNull.Value,
                ["recordedAt"] = DateTime.UtcNow
            });

            await col.UpdateOneAsync(
                Builders<BsonDocument>.Filter.Eq("recommendationId", req.RecommendationId),
                update,
                cancellationToken: ct);
        }
        catch
        {
            TripCircuit();
        }
    }
    public bool IsConfigured => _database != null;

    // Recent recommendation runs for the Super Admin AI page (newest first).
    // Returns null when MongoDB is not configured or not reachable.
    public async Task<List<AiRecommendationLogItem>?> TryGetRecentRecommendationsAsync(int limit, CancellationToken ct = default)
    {
        if (_database == null || !IsAvailable()) return null;
        try
        {
            await EnsureIndexesAsync(ct);
            var col = _database.GetCollection<BsonDocument>("ai_cell_recommendations");
            var docs = await col.Find(FilterDefinition<BsonDocument>.Empty)
                .Sort(Builders<BsonDocument>.Sort.Descending("createdAt"))
                .Limit(Math.Clamp(limit, 1, 200))
                .ToListAsync(ct);

            return docs.Select(d =>
            {
                var ranked = d.GetValue("rankedCells", new BsonArray()).AsBsonArray;
                var top = ranked.Count > 0 && ranked[0].IsBsonDocument ? ranked[0].AsBsonDocument : null;
                var outcome = d.GetValue("outcome", BsonNull.Value);
                var outcomeDoc = outcome.IsBsonDocument ? outcome.AsBsonDocument : null;
                var fact = d.GetValue("prisonerFact", BsonNull.Value);
                var factDoc = fact.IsBsonDocument ? fact.AsBsonDocument : null;

                return new AiRecommendationLogItem(
                    RecommendationId: d.GetValue("recommendationId", "").ToString() ?? "",
                    Source: d.GetValue("source", "").ToString() ?? "",
                    FallbackReason: d.GetValue("fallbackReason", BsonNull.Value).IsBsonNull ? null : d["fallbackReason"].ToString(),
                    SecurityClassification: factDoc?.GetValue("securityClassification", "").ToString(),
                    EligibleCellCount: d.GetValue("eligibleCellCount", 0).ToInt32(),
                    TopCellNumber: top?.GetValue("cellNumber", "").ToString(),
                    TopScore: top != null ? top.GetValue("score", 0).ToInt32() : null,
                    Outcome: outcomeDoc?.GetValue("status", BsonNull.Value).IsBsonNull == false ? outcomeDoc["status"].ToString() : null,
                    ChosenCellId: outcomeDoc != null && outcomeDoc.GetValue("chosenCellId", BsonNull.Value).IsNumeric ? outcomeDoc["chosenCellId"].ToInt32() : null,
                    CreatedAt: d.GetValue("createdAt", BsonNull.Value).IsValidDateTime ? d["createdAt"].ToUniversalTime() : null);
            }).ToList();
        }
        catch
        {
            TripCircuit();
            return null;
        }
    }

    // Quick reachability check for the Super Admin AI status card.
    public async Task<bool> PingAsync(CancellationToken ct = default)
    {
        if (_database == null) return false;
        try
        {
            await _database.RunCommandAsync((Command<BsonDocument>)"{ ping: 1 }", cancellationToken: ct);
            return true;
        }
        catch
        {
            TripCircuit();
            return false;
        }
    }
}

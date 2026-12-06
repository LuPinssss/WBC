using System.Text.Json.Serialization;

namespace WBC.api.Services.AI;

public sealed class AiSettings
{
    public string GeminiApiKey { get; set; } = string.Empty;
    public string GeminiModel { get; set; } = "gemini-3.5-flash-lite";
    public string MongoConnectionString { get; set; } = "mongodb://127.0.0.1:27017";
    public string MongoDatabaseName { get; set; } = "wbc_ai_db";
}

public sealed record CandidateCellFact(
    int CellID,
    string CellNumber,
    string? Building,
    string? Block,
    string SecurityLevel,
    string? CellType,
    int Capacity,
    int ActiveOccupants,
    int FreeBeds,
    int ActiveRestrictionConflictsWithOccupants
);

public sealed record AnonymizedPrisonerFact(
    string SecurityClassification,
    string LegalStatus,
    string PrisonerCategory,
    int ActiveRestrictionCount
);

public sealed record RankedCellRecommendation(
    [property: JsonPropertyName("cellId")] int CellID,
    [property: JsonPropertyName("cellNumber")] string CellNumber,
    [property: JsonPropertyName("building")] string Building,
    [property: JsonPropertyName("block")] string Block,
    [property: JsonPropertyName("score")] int Score,
    [property: JsonPropertyName("reasons")] List<string> Reasons,
    [property: JsonPropertyName("warnings")] List<string> Warnings
);

public sealed record CellRecommendationResponse(
    string RecommendationId,
    int PrisonerID,
    string Source, // "Gemini" | "Cache" | "RuleFallback"
    string? FallbackReason,
    List<RankedCellRecommendation> Recommendations
);

public sealed record RecordRecommendationOutcomeRequest(
    string RecommendationId,
    int PrisonerID,
    int? ChosenCellID,
    string Outcome, // "Accepted" | "Overridden" | "Rejected"
    string? Notes
);

public sealed record AiRecommendationLogItem(
    string RecommendationId,
    string Source,
    string? FallbackReason,
    string? SecurityClassification,
    int EligibleCellCount,
    string? TopCellNumber,
    int? TopScore,
    string? Outcome,
    int? ChosenCellId,
    DateTime? CreatedAt
);

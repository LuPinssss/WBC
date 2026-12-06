using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace WBC.api.Services.AI;

public sealed class GeminiCellRankerService
{
    private readonly HttpClient _http;
    private readonly IConfiguration _config;

    private readonly ILogger<GeminiCellRankerService> _logger;

    public const string DefaultModel = "gemini-3.5-flash-lite";

    public GeminiCellRankerService(HttpClient http, IConfiguration config, ILogger<GeminiCellRankerService> logger)
    {
        _http = http;
        _config = config;
        _logger = logger;
    }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_config["Gemini:ApiKey"]);

    public string ModelName => string.IsNullOrWhiteSpace(_config["Gemini:Model"])
        ? DefaultModel
        : _config["Gemini:Model"]!.Trim();

    private static bool IsTransientStatus(HttpStatusCode code) =>
        code == HttpStatusCode.TooManyRequests ||
        code == HttpStatusCode.ServiceUnavailable ||
        code == HttpStatusCode.GatewayTimeout;

    private static string StripMarkdownCodeFences(string raw)
    {
        var trimmed = raw.Trim();
        if (!trimmed.StartsWith("```", StringComparison.Ordinal))
            return trimmed;

        var firstNewline = trimmed.IndexOf('\n');
        if (firstNewline >= 0)
            trimmed = trimmed[(firstNewline + 1)..];

        var lastFence = trimmed.LastIndexOf("```", StringComparison.Ordinal);
        if (lastFence >= 0)
            trimmed = trimmed[..lastFence];

        return trimmed.Trim();
    }

    public async Task<(bool Success, string? Error, List<RankedCellRecommendation>? Ranked)> RankAsync(
        AnonymizedPrisonerFact prisoner,
        List<CandidateCellFact> eligibleCells,
        bool isTransfer = false,
        CancellationToken ct = default)
    {
        var apiKey = _config["Gemini:ApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey))
            return (false, "Gemini API key is not configured (Gemini:ApiKey), so the rule-based ranking was used.", null);

        if (eligibleCells.Count == 0)
            return (true, null, new List<RankedCellRecommendation>());

        var model = ModelName;

        // The key travels in the x-goog-api-key header, never in the URL, so it cannot end up
        // in HttpClient request logs, proxy logs or exception messages.
        var url = $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent";

        var promptPayload = new
        {
            system_instruction = new
            {
                parts = new[]
                {
                    new
                    {
                        text = "You are a correctional housing ranker. Rank ONLY the provided eligible cells by score (1-99) " +
                               "for either a new placement or an intra-facility cell transfer. " +
                               "Never invent cell IDs or override hard safety. Keep reasons and warnings concise and operational."
                    }
                }
            },
            contents = new[]
            {
                new
                {
                    parts = new[]
                    {
                        new
                        {
                            text = JsonSerializer.Serialize(new
                            {
                                placement_mode = isTransfer ? "transfer" : "new_assignment",
                                prisoner_profile = prisoner,
                                eligible_cells = eligibleCells.Select(c => new
                                {
                                    c.CellID,
                                    c.CellNumber,
                                    c.Building,
                                    c.Block,
                                    c.SecurityLevel,
                                    c.CellType,
                                    c.Capacity,
                                    c.ActiveOccupants,
                                    c.FreeBeds
                                })
                            })
                        }
                    }
                }
            },
            generationConfig = new
            {
                temperature = 0.2,
                responseMimeType = "application/json",
                responseSchema = new
                {
                    type = "ARRAY",
                    items = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            cellId = new { type = "INTEGER" },
                            score = new { type = "INTEGER" },
                            reasons = new { type = "ARRAY", items = new { type = "STRING" } },
                            warnings = new { type = "ARRAY", items = new { type = "STRING" } }
                        },
                        required = new[] { "cellId", "score", "reasons", "warnings" }
                    }
                }
            }
        };

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(10));

        try
        {
            HttpResponseMessage? resp = null;
            const int maxRetries = 2;

            for (var attempt = 0; attempt <= maxRetries; attempt++)
            {
                resp?.Dispose();
                using var request = new HttpRequestMessage(HttpMethod.Post, url)
                {
                    Content = JsonContent.Create(promptPayload)
                };
                request.Headers.Add("x-goog-api-key", apiKey.Trim());
                resp = await _http.SendAsync(request, timeoutCts.Token);

                if (resp.IsSuccessStatusCode || !IsTransientStatus(resp.StatusCode) || attempt == maxRetries)
                    break;

                var delayMs = (attempt + 1) * 600 + Random.Shared.Next(100, 300);
                await Task.Delay(delayMs, timeoutCts.Token);
            }

            using (resp!)
            {
                if (!resp.IsSuccessStatusCode)
                {
                    var errBody = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
                    var snippet = errBody.Length > 300 ? errBody[..300] : errBody;
                    // Full detail goes to the server log only; the browser gets a short reason.
                    _logger.LogWarning("Gemini returned HTTP {Status}: {Body}", (int)resp.StatusCode, snippet);
                    return (false, DescribeHttpFailure(resp.StatusCode), null);
                }

                using var doc = await JsonDocument.ParseAsync(
                    await resp.Content.ReadAsStreamAsync(timeoutCts.Token),
                    cancellationToken: timeoutCts.Token);

                var rawText = doc.RootElement
                    .GetProperty("candidates")[0]
                    .GetProperty("content")
                    .GetProperty("parts")[0]
                    .GetProperty("text")
                    .GetString();

                if (string.IsNullOrWhiteSpace(rawText))
                    return (false, "Empty Gemini response.", null);

                var cleanedJson = StripMarkdownCodeFences(rawText);

                var parsed = JsonSerializer.Deserialize<List<RankedCellRecommendation>>(
                    cleanedJson,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });

                if (parsed == null || parsed.Count == 0)
                    return (false, "Unparseable Gemini ranking list.", null);

                var lookup = eligibleCells.ToDictionary(c => c.CellID);
                var hydrated = new List<RankedCellRecommendation>();
                var seen = new HashSet<int>();

                foreach (var item in parsed)
                {
                    if (!lookup.TryGetValue(item.CellID, out var cell) || !seen.Add(item.CellID))
                        continue;

                    hydrated.Add(new RankedCellRecommendation(
                        CellID: cell.CellID,
                        CellNumber: cell.CellNumber,
                        Building: cell.Building ?? "Main Building",
                        Block: cell.Block ?? "General",
                        Score: Math.Clamp(item.Score, 1, 99),
                        Reasons: item.Reasons?.Where(r => !string.IsNullOrWhiteSpace(r)).Take(3).ToList()
                                 ?? new List<string> { "Ranked by Gemini AI" },
                        Warnings: item.Warnings?.Where(w => !string.IsNullOrWhiteSpace(w)).Take(3).ToList()
                                  ?? new List<string>()
                    ));
                }

                if (hydrated.Count == 0)
                    return (false, "Gemini returned no valid eligible cell IDs.", null);

                return (true, null, hydrated.OrderByDescending(x => x.Score).ToList());
            }
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return (false, "Gemini did not answer within 10 seconds; rule-based ranking used.", null);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Gemini ranking failed.");
            return (false, "Gemini response could not be used; rule-based ranking used.", null);
        }
    }

    private static string DescribeHttpFailure(HttpStatusCode code) => code switch
    {
        HttpStatusCode.BadRequest => "Gemini rejected the request (check Gemini:Model); rule-based ranking used.",
        HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => "Gemini API key was rejected; rule-based ranking used.",
        HttpStatusCode.NotFound => "Gemini model not found (check Gemini:Model); rule-based ranking used.",
        HttpStatusCode.TooManyRequests => "Gemini quota or rate limit reached; rule-based ranking used.",
        _ => $"Gemini unavailable (HTTP {(int)code}); rule-based ranking used."
    };
}
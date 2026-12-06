using System.Net;
using System.Net.Mail;

namespace WBC.api.Services.Email;

// Sends mail through the SMTP server in the "Email" config section:
//   Email:Smtp:Host, Email:Smtp:Port (587), Email:Smtp:EnableSsl (true),
//   Email:Smtp:Username, Email:Smtp:Password, Email:From
// Without Email:Smtp:Host nothing is sent. In Development the message is written
// to the API console instead, so the reset flow can still be tested locally.
public sealed class SmtpEmailSender : IEmailSender
{
    private readonly IConfiguration _config;
    private readonly IHostEnvironment _env;
    private readonly ILogger<SmtpEmailSender> _logger;

    public SmtpEmailSender(IConfiguration config, IHostEnvironment env, ILogger<SmtpEmailSender> logger)
    {
        _config = config;
        _env = env;
        _logger = logger;
    }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_config["Email:Smtp:Host"]);

    public async Task SendAsync(string toAddress, string subject, string body, CancellationToken ct = default)
    {
        if (!IsConfigured)
        {
            if (_env.IsDevelopment())
            {
                _logger.LogWarning(
                    "Email is not configured (Email:Smtp:Host). Development only, message for {To}:\n{Subject}\n{Body}",
                    toAddress, subject, body);
            }
            else
            {
                _logger.LogError(
                    "Email is not configured (Email:Smtp:Host), so the message '{Subject}' could not be sent.",
                    subject);
            }
            return;
        }

        var from = _config["Email:From"];
        if (string.IsNullOrWhiteSpace(from))
        {
            from = _config["Email:Smtp:Username"] ?? "no-reply@wbc.local";
        }

        using var message = new MailMessage(from, toAddress, subject, body);
        using var client = new SmtpClient(_config["Email:Smtp:Host"]!.Trim())
        {
            Port = int.TryParse(_config["Email:Smtp:Port"], out var port) ? port : 587,
            EnableSsl = !string.Equals(_config["Email:Smtp:EnableSsl"], "false", StringComparison.OrdinalIgnoreCase),
            DeliveryMethod = SmtpDeliveryMethod.Network
        };

        var username = _config["Email:Smtp:Username"];
        if (!string.IsNullOrWhiteSpace(username))
        {
            client.Credentials = new NetworkCredential(username, _config["Email:Smtp:Password"]);
        }

        await client.SendMailAsync(message, ct);
    }
}

namespace WBC.api.Services.Email;

public interface IEmailSender
{
    // True when real email delivery (SMTP) is configured.
    bool IsConfigured { get; }

    Task SendAsync(string toAddress, string subject, string body, CancellationToken ct = default);
}

using System.Security.Cryptography;

namespace WBC.api.Services;

public class AesEncryptionService : IEncryptionService
{
    private readonly byte[] _key;

    private const int NonceSize = 12;
    private const int TagSize = 16;

    public AesEncryptionService(IConfiguration configuration)
    {
        var keyString = configuration["Encryption:Key"];

        if (string.IsNullOrWhiteSpace(keyString))
        {
            throw new InvalidOperationException(
                "Encryption key is not configured."
            );
        }

        try
        {
            _key = Convert.FromBase64String(keyString);
        }
        catch (FormatException)
        {
            throw new InvalidOperationException(
                "Encryption key must be valid Base64."
            );
        }

        if (_key.Length != 32)
        {
            throw new InvalidOperationException(
                "AES-256 requires a 32-byte encryption key."
            );
        }
    }

    public string Encrypt(string plainText)
    {
        ArgumentNullException.ThrowIfNull(plainText);

        byte[] nonce = RandomNumberGenerator.GetBytes(NonceSize);
        byte[] plainBytes = System.Text.Encoding.UTF8.GetBytes(plainText);
        byte[] cipherBytes = new byte[plainBytes.Length];
        byte[] tag = new byte[TagSize];

        using (var aes = new AesGcm(_key, TagSize))
        {
            aes.Encrypt(nonce, plainBytes, cipherBytes, tag);
        }

        // Combine nonce + authentication tag + ciphertext.
        byte[] result = new byte[
            NonceSize + TagSize + cipherBytes.Length
        ];

        Buffer.BlockCopy(nonce, 0, result, 0, NonceSize);
        Buffer.BlockCopy(tag, 0, result, NonceSize, TagSize);
        Buffer.BlockCopy(
            cipherBytes, 0, result,
            NonceSize + TagSize, cipherBytes.Length
        );

        return Convert.ToBase64String(result);
    }

    public string Decrypt(string encryptedText)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(encryptedText);

        byte[] encryptedBytes =
            Convert.FromBase64String(encryptedText);

        if (encryptedBytes.Length < NonceSize + TagSize)
        {
            throw new CryptographicException(
                "Invalid encrypted data."
            );
        }

        byte[] nonce = encryptedBytes[..NonceSize];
        byte[] tag = encryptedBytes[NonceSize..(NonceSize + TagSize)];
        byte[] cipherBytes = encryptedBytes[(NonceSize + TagSize)..];

        byte[] plainBytes = new byte[cipherBytes.Length];

        using (var aes = new AesGcm(_key, TagSize))
        {
            aes.Decrypt(nonce, cipherBytes, tag, plainBytes);
        }

        return System.Text.Encoding.UTF8.GetString(plainBytes);
    }
}

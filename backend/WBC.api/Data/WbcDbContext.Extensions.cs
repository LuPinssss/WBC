using Microsoft.EntityFrameworkCore;
using WBC.api.Models.Entities;

namespace WBC.api.Data;

public partial class WbcDbContext
{
    public virtual DbSet<passwordresettoken> passwordresettokens { get; set; }

    public virtual DbSet<visitorprofileupdaterequest> visitorprofileupdaterequests { get; set; }

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<passwordresettoken>(entity =>
        {
            entity.ToTable("passwordresettokens");
            entity.HasKey(e => e.TokenID).HasName("PRIMARY");

            entity.HasIndex(e => e.UserID, "IX_PasswordResetTokens_UserID");
            entity.HasIndex(e => e.TokenHash, "UQ_PasswordResetTokens_TokenHash").IsUnique();

            entity.Property(e => e.TokenID).HasColumnType("int(11)");
            entity.Property(e => e.UserID).HasColumnType("int(11)");
            entity.Property(e => e.TokenHash).HasMaxLength(64).IsFixedLength();
            entity.Property(e => e.CreatedAt).HasColumnType("datetime");
            entity.Property(e => e.ExpiresAt).HasColumnType("datetime");
            entity.Property(e => e.UsedAt).HasColumnType("datetime");
            entity.Property(e => e.FailedAttempts).HasColumnType("int(11)");
            entity.Property(e => e.RequestedIP).HasMaxLength(45);

            entity.HasOne(d => d.User).WithMany()
                .HasForeignKey(d => d.UserID)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_PasswordResetTokens_Users");
        });

        modelBuilder.Entity<visitorprofileupdaterequest>(entity =>
        {
            entity.ToTable("visitorprofileupdaterequests");
            entity.HasKey(e => e.RequestID).HasName("PRIMARY");

            entity.HasIndex(e => new { e.VisitorID, e.Status }, "IX_VisitorProfileUpdateRequests_Visitor_Status");
            entity.HasIndex(e => new { e.Status, e.SubmittedAt }, "IX_VisitorProfileUpdateRequests_Status_Submitted");

            entity.Property(e => e.RequestID).HasColumnType("int(11)");
            entity.Property(e => e.VisitorID).HasColumnType("int(11)");
            entity.Property(e => e.RequestedByUserID).HasColumnType("int(11)");
            entity.Property(e => e.Status).HasMaxLength(20);
            entity.Property(e => e.OldValuesJson).HasColumnType("text");
            entity.Property(e => e.NewValuesJson).HasColumnType("text");
            entity.Property(e => e.EncryptedValidIDNumber).HasMaxLength(512);
            entity.Property(e => e.PreviousVerificationStatus).HasMaxLength(30);
            entity.Property(e => e.SubmittedAt).HasColumnType("datetime");
            entity.Property(e => e.ReviewedByUserID).HasColumnType("int(11)");
            entity.Property(e => e.ReviewedAt).HasColumnType("datetime");
            entity.Property(e => e.ReviewReason).HasMaxLength(500);

            entity.HasOne(d => d.Visitor).WithMany()
                .HasForeignKey(d => d.VisitorID)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_VisitorProfileUpdateRequests_Visitors");

            entity.HasOne(d => d.RequestedByUser).WithMany()
                .HasForeignKey(d => d.RequestedByUserID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_VisitorProfileUpdateRequests_RequestedBy");

            entity.HasOne(d => d.ReviewedByUser).WithMany()
                .HasForeignKey(d => d.ReviewedByUserID)
                .OnDelete(DeleteBehavior.SetNull)
                .HasConstraintName("FK_VisitorProfileUpdateRequests_ReviewedBy");
        });
    }
}

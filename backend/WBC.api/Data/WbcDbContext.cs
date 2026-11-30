using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore;
using WBC.api.Models.Entities;

namespace WBC.api.Data;

public partial class WbcDbContext : DbContext
{
    public WbcDbContext(DbContextOptions<WbcDbContext> options)
        : base(options)
    {
    }

    public virtual DbSet<auditlog> auditlogs { get; set; }

    public virtual DbSet<cell> cells { get; set; }

    public virtual DbSet<cellassignment> cellassignments { get; set; }

    public virtual DbSet<prisoner> prisoners { get; set; }

    public virtual DbSet<prisonersentence> prisonersentences { get; set; }

    public virtual DbSet<role> roles { get; set; }

    public virtual DbSet<separationrestriction> separationrestrictions { get; set; }

    public virtual DbSet<user> users { get; set; }

    public virtual DbSet<visitappointment> visitappointments { get; set; }

    public virtual DbSet<visitor> visitors { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder
            .UseCollation("utf8mb4_unicode_ci")
            .HasCharSet("utf8mb4");

        modelBuilder.Entity<auditlog>(entity =>
        {
            entity.HasKey(e => e.AuditLogID).HasName("PRIMARY");

            entity.HasIndex(e => e.UserID, "FK_AuditLogs_Users");

            entity.Property(e => e.AuditLogID).HasColumnType("int(11)");
            entity.Property(e => e.Action).HasMaxLength(100);
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.Description).HasColumnType("text");
            entity.Property(e => e.EntityID).HasColumnType("int(11)");
            entity.Property(e => e.EntityName).HasMaxLength(100);
            entity.Property(e => e.IPAddress).HasMaxLength(45);
            entity.Property(e => e.UserID).HasColumnType("int(11)");

            entity.HasOne(d => d.User).WithMany(p => p.auditlogs)
                .HasForeignKey(d => d.UserID)
                .OnDelete(DeleteBehavior.SetNull)
                .HasConstraintName("FK_AuditLogs_Users");
        });

        modelBuilder.Entity<cell>(entity =>
        {
            entity.HasKey(e => e.CellID).HasName("PRIMARY");

            entity.HasIndex(
                e => new { e.Building, e.Block, e.CellNumber },
                "UQ_Cells_Building_Block_CellNumber")
                .IsUnique();

            entity.Property(e => e.CellID).HasColumnType("int(11)");
            entity.Property(e => e.Block).HasMaxLength(100);
            entity.Property(e => e.Building).HasMaxLength(100);
            entity.Property(e => e.Capacity).HasColumnType("int(11)");
            entity.Property(e => e.CellNumber).HasMaxLength(20);
            entity.Property(e => e.CellType).HasMaxLength(50);
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.SecurityLevel).HasMaxLength(20);
            entity.Property(e => e.Status)
                .HasMaxLength(30)
                .HasDefaultValueSql("'Available'");
        });

        modelBuilder.Entity<cellassignment>(entity =>
        {
            entity.HasKey(e => e.AssignmentID).HasName("PRIMARY");

            entity.HasIndex(e => e.PrisonerID, "FK_CellAssignments_Prisoners");

            entity.HasIndex(e => e.AssignedByUserID, "FK_CellAssignments_Users");

            entity.HasIndex(e => new { e.CellID, e.ReleasedAt }, "IDX_CellAssignments_Cell_Released");

            entity.HasIndex(e => e.ActivePrisonerID, "UQ_Active_Prisoner").IsUnique();

            entity.Property(e => e.AssignmentID).HasColumnType("int(11)");
            entity.Property(e => e.ActivePrisonerID)
                .HasComputedColumnSql("case when `ReleasedAt` is null then `PrisonerID` else NULL end", true)
                .HasColumnType("int(11)");
            entity.Property(e => e.AssignedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.AssignedByUserID).HasColumnType("int(11)");
            entity.Property(e => e.CellID).HasColumnType("int(11)");
            entity.Property(e => e.PrisonerID).HasColumnType("int(11)");
            entity.Property(e => e.ReleasedAt).HasColumnType("datetime");
            entity.Property(e => e.Remarks).HasMaxLength(255);

            entity.HasOne(d => d.AssignedByUser).WithMany(p => p.cellassignments)
                .HasForeignKey(d => d.AssignedByUserID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_CellAssignments_Users");

            entity.HasOne(d => d.Cell).WithMany(p => p.cellassignments)
                .HasForeignKey(d => d.CellID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_CellAssignments_Cells");

            entity.HasOne(d => d.Prisoner).WithMany(p => p.cellassignments)
                .HasForeignKey(d => d.PrisonerID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_CellAssignments_Prisoners");
        });

        modelBuilder.Entity<prisoner>(entity =>
        {
            entity.HasKey(e => e.PrisonerID).HasName("PRIMARY");

            entity.Property(e => e.PrisonerID).HasColumnType("int(11)");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.FirstName).HasMaxLength(100);
            entity.Property(e => e.Gender).HasMaxLength(20);
            entity.Property(e => e.LastName).HasMaxLength(100);
            entity.Property(e => e.LegalStatus).HasMaxLength(30);
            entity.Property(e => e.PrisonerCategory).HasMaxLength(30);
            entity.Property(e => e.SecurityClassification).HasMaxLength(20);
            entity.Property(e => e.Status)
                .HasMaxLength(30)
                .HasDefaultValueSql("'Active'");
        });

        modelBuilder.Entity<prisonersentence>(entity =>
        {
            entity.HasKey(e => e.SentenceID).HasName("PRIMARY");

            entity.HasIndex(e => e.PrisonerID, "IDX_PrisonerSentences_Prisoner");

            entity.Property(e => e.SentenceID).HasColumnType("int(11)");
            entity.Property(e => e.CaseNumber).HasMaxLength(100);
            entity.Property(e => e.CourtName).HasMaxLength(150);
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.PrisonerID).HasColumnType("int(11)");
            entity.Property(e => e.SentenceDays).HasColumnType("int(11)");
            entity.Property(e => e.SentenceMonths).HasColumnType("int(11)");
            entity.Property(e => e.SentenceNature)
                .HasMaxLength(30)
                .HasDefaultValueSql("'Fixed Term'");
            entity.Property(e => e.SentenceYears).HasColumnType("int(11)");

            entity.HasOne(d => d.Prisoner).WithMany(p => p.prisonersentences)
                .HasForeignKey(d => d.PrisonerID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_PrisonerSentences_Prisoners");
        });

        modelBuilder.Entity<role>(entity =>
        {
            entity.HasKey(e => e.RoleID).HasName("PRIMARY");

            entity.HasIndex(e => e.RoleName, "RoleName").IsUnique();

            entity.Property(e => e.RoleID).HasColumnType("int(11)");
            entity.Property(e => e.Description).HasMaxLength(255);
            entity.Property(e => e.RoleName).HasMaxLength(50);
        });

        modelBuilder.Entity<separationrestriction>(entity =>
        {
            entity.HasKey(e => e.RestrictionID).HasName("PRIMARY");

            entity.HasIndex(e => e.CreatedByUserID, "FK_Separation_Users");

            entity.HasIndex(e => new { e.PrisonerID1, e.IsActive }, "IDX_Separation_Prisoner1_Active");

            entity.HasIndex(e => new { e.PrisonerID2, e.IsActive }, "IDX_Separation_Prisoner2_Active");

            entity.HasIndex(e => new { e.PrisonerIDLow, e.PrisonerIDHigh }, "UQ_Normalized_Separation_Pair").IsUnique();

            entity.HasIndex(e => new { e.PrisonerID1, e.PrisonerID2 }, "UQ_Separation_Pair").IsUnique();

            entity.Property(e => e.RestrictionID).HasColumnType("int(11)");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.CreatedByUserID).HasColumnType("int(11)");
            entity.Property(e => e.IsActive)
                .IsRequired()
                .HasDefaultValueSql("'1'");
            entity.Property(e => e.PrisonerID1).HasColumnType("int(11)");
            entity.Property(e => e.PrisonerID2).HasColumnType("int(11)");
            entity.Property(e => e.PrisonerIDHigh)
                .HasComputedColumnSql("greatest(`PrisonerID1`,`PrisonerID2`)", true)
                .HasColumnType("int(11)");
            entity.Property(e => e.PrisonerIDLow)
                .HasComputedColumnSql("least(`PrisonerID1`,`PrisonerID2`)", true)
                .HasColumnType("int(11)");
            entity.Property(e => e.Reason).HasMaxLength(255);

            entity.HasOne(d => d.CreatedByUser).WithMany(p => p.separationrestrictions)
                .HasForeignKey(d => d.CreatedByUserID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_Separation_Users");

            entity.HasOne(d => d.PrisonerID1Navigation).WithMany(p => p.separationrestrictionPrisonerID1Navigations)
                .HasForeignKey(d => d.PrisonerID1)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_Separation_Prisoner1");

            entity.HasOne(d => d.PrisonerID2Navigation).WithMany(p => p.separationrestrictionPrisonerID2Navigations)
                .HasForeignKey(d => d.PrisonerID2)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_Separation_Prisoner2");
        });

        modelBuilder.Entity<user>(entity =>
        {
            entity.HasKey(e => e.UserID).HasName("PRIMARY");

            entity.HasIndex(e => e.Email, "Email").IsUnique();

            entity.HasIndex(e => e.RoleID, "FK_Users_Roles");

            entity.Property(e => e.UserID).HasColumnType("int(11)");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.Email).HasMaxLength(150);
            entity.Property(e => e.FirstName).HasMaxLength(100);
            entity.Property(e => e.IsActive)
                .IsRequired()
                .HasDefaultValueSql("'1'");
            entity.Property(e => e.LastName).HasMaxLength(100);
            entity.Property(e => e.PasswordHash).HasMaxLength(255);
            entity.Property(e => e.RoleID).HasColumnType("int(11)");

            entity.HasOne(d => d.Role).WithMany(p => p.users)
                .HasForeignKey(d => d.RoleID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_Users_Roles");
        });

        modelBuilder.Entity<visitappointment>(entity =>
        {
            entity.HasKey(e => e.AppointmentID).HasName("PRIMARY");

            entity.HasIndex(e => e.ApprovedByUserID, "FK_VisitAppointments_Users");

            entity.HasIndex(e => e.VisitorID, "FK_VisitAppointments_Visitors");

            entity.HasIndex(e => new { e.PrisonerID, e.AppointmentDate, e.Status }, "IDX_VisitAppointments_Prisoner_Date_Status");

            entity.Property(e => e.AppointmentID).HasColumnType("int(11)");
            entity.Property(e => e.ApprovedAt).HasColumnType("datetime");
            entity.Property(e => e.ApprovedByUserID).HasColumnType("int(11)");
            entity.Property(e => e.CheckInTime).HasColumnType("datetime");
            entity.Property(e => e.CheckOutTime).HasColumnType("datetime");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.EndTime).HasColumnType("time");
            entity.Property(e => e.PrisonerID).HasColumnType("int(11)");
            entity.Property(e => e.Purpose).HasMaxLength(255);
            entity.Property(e => e.StartTime).HasColumnType("time");
            entity.Property(e => e.Status)
                .HasMaxLength(30)
                .HasDefaultValueSql("'Pending'");
            entity.Property(e => e.VisitorID).HasColumnType("int(11)");

            entity.HasOne(d => d.ApprovedByUser).WithMany(p => p.visitappointments)
                .HasForeignKey(d => d.ApprovedByUserID)
                .HasConstraintName("FK_VisitAppointments_Users");

            entity.HasOne(d => d.Prisoner).WithMany(p => p.visitappointments)
                .HasForeignKey(d => d.PrisonerID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_VisitAppointments_Prisoners");

            entity.HasOne(d => d.Visitor).WithMany(p => p.visitappointments)
                .HasForeignKey(d => d.VisitorID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_VisitAppointments_Visitors");
        });

        modelBuilder.Entity<visitor>(entity =>
        {
            entity.HasKey(e => e.VisitorID).HasName("PRIMARY");

            entity.HasIndex(e => e.UserID, "UQ_Visitors_UserID").IsUnique();

            entity.Property(e => e.VisitorID).HasColumnType("int(11)");
            entity.Property(e => e.ContactNumber).HasMaxLength(20);
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("current_timestamp()")
                .HasColumnType("datetime");
            entity.Property(e => e.FirstName).HasMaxLength(100);
            entity.Property(e => e.LastName).HasMaxLength(100);
            entity.Property(e => e.RelationshipToPrisoner).HasMaxLength(50);
            entity.Property(e => e.UserID).HasColumnType("int(11)");
            entity.Property(e => e.ValidIDNumber).HasMaxLength(512);
            entity.Property(e => e.ValidIDType).HasMaxLength(50);
            entity.Property(e => e.VerificationStatus)
                .HasMaxLength(30)
                .HasDefaultValueSql("'Pending'");

            entity.HasOne(d => d.User).WithOne(p => p.visitor)
                .HasForeignKey<visitor>(d => d.UserID)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_Visitors_Users");
        });

        OnModelCreatingPartial(modelBuilder);
    }

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder);
}

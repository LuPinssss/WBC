
from sqlalchemy import text
from etl_database import etl_engine


# Only these predefined source tables are allowed.
SOURCE_TABLES = {
    "prisoners": "wbc_db_restored.prisoners",
    "cells": "wbc_db_restored.cells",
    "cellassignments": "wbc_db_restored.cellassignments",
}


def run_incremental_load(connection, source_table, count_query, load_query):
    """
    Load only records modified since the last successful ETL run.

    The watermark update and data load use the same transaction.
    """

    if source_table not in SOURCE_TABLES:
        raise ValueError(f"Unsupported source table: {source_table}")

    # Get and lock this source table's watermark.
    watermark_query = text("""
        SELECT LastSuccessfulLoad
        FROM wbc_warehouse_restored.ETLControl
        WHERE SourceTable = :source_table
        FOR UPDATE
    """)

    watermark = connection.execute(
        watermark_query,
        {"source_table": source_table}
    ).scalar_one_or_none()

    # Count records that will be processed.
    parameters = {"watermark": watermark}

    total_to_process = connection.execute(
        count_query,
        parameters
    ).scalar_one()

    print(
        f"\n{source_table}: "
        f"{total_to_process} record(s) to process."
    )

    # Extract and load the new or modified records.
    connection.execute(load_query, parameters)

    # Find the newest modification timestamp in the source table.
    max_updated_query = text(
        f"SELECT MAX(UpdatedAt) FROM {SOURCE_TABLES[source_table]}"
    )

    new_watermark = connection.execute(
        max_updated_query
    ).scalar_one()

    # Advance the watermark only after the load succeeds.
    if new_watermark is not None:
        update_watermark_query = text("""
            UPDATE wbc_warehouse_restored.ETLControl
            SET LastSuccessfulLoad = :new_watermark
            WHERE SourceTable = :source_table
        """)

        result = connection.execute(
            update_watermark_query,
            {
                "new_watermark": new_watermark,
                "source_table": source_table
            }
        )

        if result.rowcount != 1:
            raise RuntimeError(
                f"Could not update watermark for {source_table}."
            )

    print(f"{source_table}: incremental load completed.")

    return total_to_process


def load_dim_prisoner(connection):
    count_query = text("""
        SELECT COUNT(*)
        FROM wbc_db_restored.prisoners
        WHERE :watermark IS NULL
           OR UpdatedAt >= :watermark
    """)

    load_query = text("""
        INSERT INTO wbc_warehouse_restored.DimPrisoner (
            SourcePrisonerID,
            Gender,
            LegalStatus,
            PrisonerCategory,
            SecurityClassification,
            PrisonerStatus,
            AdmissionDate
        )
        SELECT
            PrisonerID,
            Gender,
            LegalStatus,
            PrisonerCategory,
            SecurityClassification,
            Status,
            AdmissionDate
        FROM wbc_db_restored.prisoners
        WHERE :watermark IS NULL
           OR UpdatedAt >= :watermark

        ON DUPLICATE KEY UPDATE
            Gender = VALUES(Gender),
            LegalStatus = VALUES(LegalStatus),
            PrisonerCategory = VALUES(PrisonerCategory),
            SecurityClassification = VALUES(SecurityClassification),
            PrisonerStatus = VALUES(PrisonerStatus),
            AdmissionDate = VALUES(AdmissionDate)
    """)

    return run_incremental_load(
        connection,
        "prisoners",
        count_query,
        load_query
    )


def load_dim_cell(connection):
    count_query = text("""
        SELECT COUNT(*)
        FROM wbc_db_restored.cells
        WHERE :watermark IS NULL
           OR UpdatedAt >= :watermark
    """)

    load_query = text("""
        INSERT INTO wbc_warehouse_restored.DimCell (
            SourceCellID,
            CellNumber,
            Capacity,
            SecurityLevel,
            CellType,
            CellStatus
        )
        SELECT
            CellID,
            CellNumber,
            Capacity,
            SecurityLevel,
            CellType,
            Status
        FROM wbc_db_restored.cells
        WHERE :watermark IS NULL
           OR UpdatedAt >= :watermark

        ON DUPLICATE KEY UPDATE
            CellNumber = VALUES(CellNumber),
            Capacity = VALUES(Capacity),
            SecurityLevel = VALUES(SecurityLevel),
            CellType = VALUES(CellType),
            CellStatus = VALUES(CellStatus)
    """)

    return run_incremental_load(
        connection,
        "cells",
        count_query,
        load_query
    )


def load_dim_date(connection):
    """
    Keep the date dimension synchronized with all assignment dates.
    This operation is intentionally a full scan.
    """

    query = text("""
        INSERT INTO wbc_warehouse_restored.DimDate (
            DateKey,
            DateValue,
            Year,
            Quarter,
            Month,
            MonthName,
            Day,
            DayOfWeek,
            DayName
        )
        SELECT
            DATE_FORMAT(event_dates.EventDate, '%Y%m%d') + 0,
            event_dates.EventDate,
            YEAR(event_dates.EventDate),
            QUARTER(event_dates.EventDate),
            MONTH(event_dates.EventDate),
            MONTHNAME(event_dates.EventDate),
            DAY(event_dates.EventDate),
            DAYOFWEEK(event_dates.EventDate),
            DAYNAME(event_dates.EventDate)
        FROM (
            SELECT DATE(AssignedAt) AS EventDate
            FROM wbc_db_restored.cellassignments

            UNION

            SELECT DATE(ReleasedAt) AS EventDate
            FROM wbc_db_restored.cellassignments
            WHERE ReleasedAt IS NOT NULL
        ) AS event_dates

        ON DUPLICATE KEY UPDATE
            DateValue = VALUES(DateValue)
    """)

    connection.execute(query)
    print("\nDimDate synchronized successfully.")


def load_fact_cell_assignment(connection):
    count_query = text("""
        SELECT COUNT(*)
        FROM wbc_db_restored.cellassignments
        WHERE :watermark IS NULL
           OR UpdatedAt >= :watermark
    """)

    load_query = text("""
        INSERT INTO wbc_warehouse_restored.FactCellAssignment (
            SourceAssignmentID,
            AssignedDateKey,
            ReleasedDateKey,
            PrisonerKey,
            CellKey,
            AssignedAt,
            ReleasedAt,
            AssignmentCount,
            DurationMinutes
        )
        SELECT
            ca.AssignmentID,
            assignedDate.DateKey,
            releasedDate.DateKey,
            dp.PrisonerKey,
            dc.CellKey,
            ca.AssignedAt,
            ca.ReleasedAt,
            1,
            CASE
                WHEN ca.ReleasedAt IS NOT NULL
                THEN ROUND(
                    TIMESTAMPDIFF(
                        SECOND,
                        ca.AssignedAt,
                        ca.ReleasedAt
                    ) / 60.0,
                    2
                )
                ELSE NULL
            END
        FROM wbc_db_restored.cellassignments ca

        INNER JOIN wbc_warehouse_restored.DimPrisoner dp
            ON dp.SourcePrisonerID = ca.PrisonerID

        INNER JOIN wbc_warehouse_restored.DimCell dc
            ON dc.SourceCellID = ca.CellID

        INNER JOIN wbc_warehouse_restored.DimDate assignedDate
            ON assignedDate.DateValue = DATE(ca.AssignedAt)

        LEFT JOIN wbc_warehouse_restored.DimDate releasedDate
            ON releasedDate.DateValue = DATE(ca.ReleasedAt)

        WHERE :watermark IS NULL
           OR ca.UpdatedAt >= :watermark

        ON DUPLICATE KEY UPDATE
            AssignedDateKey = VALUES(AssignedDateKey),
            ReleasedDateKey = VALUES(ReleasedDateKey),
            PrisonerKey = VALUES(PrisonerKey),
            CellKey = VALUES(CellKey),
            AssignedAt = VALUES(AssignedAt),
            ReleasedAt = VALUES(ReleasedAt),
            AssignmentCount = VALUES(AssignmentCount),
            DurationMinutes = VALUES(DurationMinutes)
    """)

    return run_incremental_load(
        connection,
        "cellassignments",
        count_query,
        load_query
    )


def verify_dimensions(connection):
    query = text("""
        SELECT
            (SELECT COUNT(*) FROM wbc_warehouse_restored.DimPrisoner)
                AS TotalPrisoners,
            (SELECT COUNT(*) FROM wbc_warehouse_restored.DimCell)
                AS TotalCells,
            (SELECT COUNT(*) FROM wbc_warehouse_restored.DimDate)
                AS TotalDates
    """)

    return connection.execute(query).mappings().one()


def verify_fact(connection):
    query = text("""
        SELECT
            COUNT(*) AS TotalAssignments,
            SUM(
                CASE WHEN ReleasedAt IS NULL
                THEN 1 ELSE 0 END
            ) AS ActiveAssignments,
            SUM(
                CASE WHEN ReleasedAt IS NOT NULL
                THEN 1 ELSE 0 END
            ) AS ReleasedAssignments
        FROM wbc_warehouse_restored.FactCellAssignment
    """)

    return connection.execute(query).mappings().one()


def verify_watermarks(connection):
    query = text("""
        SELECT SourceTable, LastSuccessfulLoad
        FROM wbc_warehouse_restored.ETLControl
        ORDER BY SourceTable
    """)

    return connection.execute(query).mappings().all()


if __name__ == "__main__":
    print("===================================")
    print("WBC DATA WAREHOUSE ETL")
    print("===================================")

    # All operations share one transaction.
    # If any operation fails, all changes are rolled back.
    with etl_engine.begin() as connection:

        print("\nStarting dimension ETL...")

        load_dim_prisoner(connection)
        load_dim_cell(connection)

        # Date dimension must be ready before fact loading.
        load_dim_date(connection)

        print("\nStarting fact ETL...")

        load_fact_cell_assignment(connection)

        print("\nVerifying warehouse...")

        dimensions = verify_dimensions(connection)
        facts = verify_fact(connection)
        watermarks = verify_watermarks(connection)

        print("\nDimension verification:")
        print(f"Prisoners: {dimensions['TotalPrisoners']}")
        print(f"Cells: {dimensions['TotalCells']}")
        print(f"Dates: {dimensions['TotalDates']}")

        print("\nFact table verification:")
        print(f"Total assignments: {facts['TotalAssignments']}")
        print(f"Active assignments: {facts['ActiveAssignments']}")
        print(f"Released assignments: {facts['ReleasedAssignments']}")

        print("\nETL watermarks:")
        for row in watermarks:
            print(
                f"{row['SourceTable']}: "
                f"{row['LastSuccessfulLoad']}"
            )

    # Reaching this point means the transaction committed.
    print("\n===================================")
    print("ETL COMPLETED SUCCESSFULLY")
    print("===================================")


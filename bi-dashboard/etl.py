from sqlalchemy import text
from etl_database import etl_engine


def load_dim_prisoner():
    query = text("""
        INSERT INTO wbc_warehouse.DimPrisoner (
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
        FROM wbc_db.prisoners
        ON DUPLICATE KEY UPDATE
            Gender = VALUES(Gender),
            LegalStatus = VALUES(LegalStatus),
            PrisonerCategory = VALUES(PrisonerCategory),
            SecurityClassification = VALUES(SecurityClassification),
            PrisonerStatus = VALUES(PrisonerStatus),
            AdmissionDate = VALUES(AdmissionDate)
    """)

    with etl_engine.begin() as connection:
        connection.execute(query)


def load_dim_cell():
    query = text("""
        INSERT INTO wbc_warehouse.DimCell (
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
        FROM wbc_db.cells
        ON DUPLICATE KEY UPDATE
            CellNumber = VALUES(CellNumber),
            Capacity = VALUES(Capacity),
            SecurityLevel = VALUES(SecurityLevel),
            CellType = VALUES(CellType),
            CellStatus = VALUES(CellStatus)
    """)

    with etl_engine.begin() as connection:
        connection.execute(query)


def load_dim_date():
    query = text("""
        INSERT INTO wbc_warehouse.DimDate (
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
            FROM wbc_db.cellassignments

            UNION

            SELECT DATE(ReleasedAt) AS EventDate
            FROM wbc_db.cellassignments
            WHERE ReleasedAt IS NOT NULL
        ) AS event_dates
        ON DUPLICATE KEY UPDATE
            DateValue = VALUES(DateValue)
    """)

    with etl_engine.begin() as connection:
        connection.execute(query)


def load_fact_cell_assignment():
    query = text("""
        INSERT INTO wbc_warehouse.FactCellAssignment (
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
        FROM wbc_db.cellassignments ca

        INNER JOIN wbc_warehouse.DimPrisoner dp
            ON dp.SourcePrisonerID = ca.PrisonerID

        INNER JOIN wbc_warehouse.DimCell dc
            ON dc.SourceCellID = ca.CellID

        INNER JOIN wbc_warehouse.DimDate assignedDate
            ON assignedDate.DateValue = DATE(ca.AssignedAt)

        LEFT JOIN wbc_warehouse.DimDate releasedDate
            ON releasedDate.DateValue = DATE(ca.ReleasedAt)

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

    with etl_engine.begin() as connection:
        connection.execute(query)


def verify_dimensions():
    query = text("""
        SELECT
            (SELECT COUNT(*) FROM DimPrisoner) AS TotalPrisoners,
            (SELECT COUNT(*) FROM DimCell) AS TotalCells
    """)

    with etl_engine.connect() as connection:
        return connection.execute(query).mappings().one()


def verify_fact():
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
        FROM FactCellAssignment
    """)

    with etl_engine.connect() as connection:
        return connection.execute(query).mappings().one()


if __name__ == "__main__":
    print("Starting dimension ETL...")

    load_dim_prisoner()
    print("DimPrisoner loaded successfully.")

    load_dim_cell()
    print("DimCell loaded successfully.")

    load_dim_date()
    print("DimDate loaded successfully.")

    load_fact_cell_assignment()
    print("FactCellAssignment loaded successfully.")

    counts = verify_dimensions()

    print("\nDimension verification:")
    print(f"Prisoners: {counts['TotalPrisoners']}")
    print(f"Cells: {counts['TotalCells']}")

    print("\nDimension ETL completed!")

    facts = verify_fact()

    print("\nFact table verification:")
    print(f"Total assignments: {facts['TotalAssignments']}")
    print(f"Active assignments: {facts['ActiveAssignments']}")
    print(f"Released assignments: {facts['ReleasedAssignments']}")

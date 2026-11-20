from sqlalchemy import text
from etl_database import etl_engine


def reconcile_assignments():
    query = text("""
        SELECT
            (SELECT COUNT(*)
             FROM wbc_db_restored.cellassignments) AS SourceCount,

            (SELECT COUNT(*)
             FROM wbc_warehouse_restored.FactCellAssignment) AS WarehouseCount,

            (SELECT COUNT(*)
             FROM wbc_db_restored.cellassignments s
             LEFT JOIN wbc_warehouse_restored.FactCellAssignment f
                ON f.SourceAssignmentID = s.AssignmentID
             WHERE f.SourceAssignmentID IS NULL) AS MissingCount,

            (SELECT COUNT(*)
             FROM wbc_warehouse_restored.FactCellAssignment f
             LEFT JOIN wbc_db_restored.cellassignments s
                ON s.AssignmentID = f.SourceAssignmentID
             WHERE s.AssignmentID IS NULL) AS ExtraCount,

            (SELECT COUNT(*)
             FROM wbc_db_restored.cellassignments s
             INNER JOIN wbc_warehouse_restored.FactCellAssignment f
                ON f.SourceAssignmentID = s.AssignmentID
             LEFT JOIN wbc_warehouse_restored.DimPrisoner p
                ON p.PrisonerKey = f.PrisonerKey
             LEFT JOIN wbc_warehouse_restored.DimCell c
                ON c.CellKey = f.CellKey
             LEFT JOIN wbc_warehouse_restored.DimDate ad
                ON ad.DateKey = f.AssignedDateKey
             LEFT JOIN wbc_warehouse_restored.DimDate rd
                ON rd.DateKey = f.ReleasedDateKey
             WHERE
                NOT (p.SourcePrisonerID <=> s.PrisonerID)
                OR NOT (c.SourceCellID <=> s.CellID)
                OR NOT (f.AssignedAt <=> s.AssignedAt)
                OR NOT (f.ReleasedAt <=> s.ReleasedAt)
                OR NOT (ad.DateValue <=> DATE(s.AssignedAt))
                OR NOT (rd.DateValue <=> DATE(s.ReleasedAt))
                OR NOT (
                    f.DurationMinutes <=>
                    CASE
                        WHEN s.ReleasedAt IS NOT NULL
                        THEN ROUND(
                            TIMESTAMPDIFF(
                                SECOND,
                                s.AssignedAt,
                                s.ReleasedAt
                            ) / 60.0,
                            2
                        )
                        ELSE NULL
                    END
                )
                OR f.AssignmentCount <> 1
            ) AS MismatchCount
    """)

    with etl_engine.connect() as connection:
        return connection.execute(query).mappings().one()


if __name__ == "__main__":
    print("===================================")
    print("WBC DATA WAREHOUSE RECONCILIATION")
    print("===================================")

    try:
        result = reconcile_assignments()

        print(f"\nSource assignments: {result['SourceCount']}")
        print(f"Warehouse assignments: {result['WarehouseCount']}")
        print(f"Missing assignments: {result['MissingCount']}")
        print(f"Extra assignments: {result['ExtraCount']}")
        print(f"Mismatched assignments: {result['MismatchCount']}")

        is_reconciled = (
            result["SourceCount"] == result["WarehouseCount"]
            and result["MissingCount"] == 0
            and result["ExtraCount"] == 0
            and result["MismatchCount"] == 0
        )

        if is_reconciled:
            print("\nRECONCILIATION PASSED")
        else:
            print("\nRECONCILIATION FAILED")

    except Exception as error:
        print("\nReconciliation failed due to an error.")
        print(error)


# WBC Data Warehouse ETL Execution Log

Date: November 21, 2026
Status: COMPLETED AND RECONCILED

## Databases

> **Note (2026-12-06):** the databases were renamed after this run. `wbc_db_restored` is now `wbc_db` and `wbc_warehouse_restored` is now `db_warehouse`. The names below are kept as they were on the day of the run, because they match the backup file names.


Source: wbc_db_restored
Warehouse: wbc_warehouse_restored
Database Server: MariaDB 10.4.32
Port: 3306

## Synthetic Data Generation

Prisoners: 5,000
Cells: 500
Cell Assignments: 5,000
Prisoner Sentences: 2,000
Separation Restrictions: 500
Visitor Accounts: 1,000
Visitor Profiles: 1,000

Total Synthetic Records: 15,000

No synthetic audit logs or visit appointments were generated.

## Warehouse ETL Results

DimPrisoner: 5,004
DimCell: 503
DimDate: 1,745
FactCellAssignment: 5,006
ETLControl: 3

Active Assignments: 3,000
Released Assignments: 2,006

## Reconciliation Results

Source Assignments: 5,006
Warehouse Assignments: 5,006
Missing Assignments: 0
Extra Assignments: 0
Mismatched Assignments: 0

Result: RECONCILIATION PASSED

## Database Backups

Pre-ETL:
C:\WBC_Backups\wbc_warehouse_restored_pre_etl_20261121_121717.sql

Post-ETL:
C:\WBC_Backups\wbc_warehouse_restored_post_etl_20261121_121936.sql

Source:
C:\WBC_Backups\wbc_db_restored_after_visitors_20261121.sql

Backup exports succeeded.
Backup restoration has not yet been tested.

## ETL Implementation

- Incremental loading using UpdatedAt timestamps
- Watermark tracking using ETLControl
- Duplicate handling using ON DUPLICATE KEY UPDATE
- Date dimension synchronization
- Transactional ETL execution
- Post-ETL source-to-warehouse reconciliation

## Next Phase

BI dashboard development and analytics validation.

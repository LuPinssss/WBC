-- Gender housing rule enforced inside the database (MariaDB 10.4 / MySQL).
-- A cell must never hold active occupants of different genders.
--
-- WHY TRIGGERS: a CHECK constraint can only look at the row being written,
-- so it cannot compare a new assignment with the other occupants of the cell.
-- A trigger can run a query, so it can.
--
-- Run this in phpMyAdmin (SQL tab) while the `restore` database is selected,
-- or from the mysql client. BACK UP THE DATABASE FIRST and test on a copy.
-- If you use the mysql client, keep the DELIMITER lines. In phpMyAdmin,
-- set the "Delimiter" box under the SQL editor to $$ instead and
-- remove the DELIMITER lines.

DROP TRIGGER IF EXISTS trg_cellassignments_gender_bi;
DROP TRIGGER IF EXISTS trg_cellassignments_gender_bu;

DELIMITER $$

-- Runs before a new assignment row is inserted.
CREATE TRIGGER trg_cellassignments_gender_bi
BEFORE INSERT ON cellassignments
FOR EACH ROW
BEGIN
    DECLARE new_gender VARCHAR(20);
    DECLARE conflicts INT DEFAULT 0;

    -- Only active assignments matter (released rows are history).
    IF NEW.ReleasedAt IS NULL THEN
        SELECT CASE LOWER(TRIM(Gender))
                   WHEN 'm' THEN 'male'
                   WHEN 'f' THEN 'female'
                   ELSE LOWER(TRIM(Gender))
               END
          INTO new_gender
          FROM prisoners
         WHERE PrisonerID = NEW.PrisonerID;

        SELECT COUNT(*)
          INTO conflicts
          FROM cellassignments ca
          JOIN prisoners p ON p.PrisonerID = ca.PrisonerID
         WHERE ca.CellID = NEW.CellID
           AND ca.ReleasedAt IS NULL
           AND ca.PrisonerID <> NEW.PrisonerID
           AND CASE LOWER(TRIM(p.Gender))
                   WHEN 'm' THEN 'male'
                   WHEN 'f' THEN 'female'
                   ELSE LOWER(TRIM(p.Gender))
               END <> new_gender;

        IF conflicts > 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Male and female prisoners cannot share a cell.';
        END IF;
    END IF;
END$$

-- Runs before an assignment row is updated. Only re-checks when the row
-- becomes active again or is moved to another cell; releasing a prisoner
-- (setting ReleasedAt) or editing remarks is always allowed.
CREATE TRIGGER trg_cellassignments_gender_bu
BEFORE UPDATE ON cellassignments
FOR EACH ROW
BEGIN
    DECLARE new_gender VARCHAR(20);
    DECLARE conflicts INT DEFAULT 0;

    IF NEW.ReleasedAt IS NULL
       AND (OLD.ReleasedAt IS NOT NULL
            OR OLD.CellID <> NEW.CellID
            OR OLD.PrisonerID <> NEW.PrisonerID) THEN

        SELECT CASE LOWER(TRIM(Gender))
                   WHEN 'm' THEN 'male'
                   WHEN 'f' THEN 'female'
                   ELSE LOWER(TRIM(Gender))
               END
          INTO new_gender
          FROM prisoners
         WHERE PrisonerID = NEW.PrisonerID;

        SELECT COUNT(*)
          INTO conflicts
          FROM cellassignments ca
          JOIN prisoners p ON p.PrisonerID = ca.PrisonerID
         WHERE ca.CellID = NEW.CellID
           AND ca.ReleasedAt IS NULL
           AND ca.AssignmentID <> NEW.AssignmentID
           AND ca.PrisonerID <> NEW.PrisonerID
           AND CASE LOWER(TRIM(p.Gender))
                   WHEN 'm' THEN 'male'
                   WHEN 'f' THEN 'female'
                   ELSE LOWER(TRIM(p.Gender))
               END <> new_gender;

        IF conflicts > 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Male and female prisoners cannot share a cell.';
        END IF;
    END IF;
END$$

DELIMITER ;

-- To remove the rule later:
--   DROP TRIGGER IF EXISTS trg_cellassignments_gender_bi;
--   DROP TRIGGER IF EXISTS trg_cellassignments_gender_bu;

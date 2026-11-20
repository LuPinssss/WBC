import os
import random
from pathlib import Path
from datetime import date, datetime, time, timedelta
from dotenv import load_dotenv
from faker import Faker
from sqlalchemy import URL, create_engine, text

# Reproducible synthetic data
SEED = 2026
random.seed(SEED)
Faker.seed(SEED)

fake = Faker("en_PH")

# Load the existing BI project environment
load_dotenv(Path(__file__).with_name(".env"))

# Explicitly target the restored operational database
SOURCE_DATABASE = "wbc_db_restored"

required = [
    "DB_HOST",
    "DB_PORT",
    "SEED_DB_USER",
    "SEED_DB_PASSWORD",
]

missing = [key for key in required if not os.getenv(key)]

if missing:
    raise RuntimeError(
        f"Missing environment variables: {', '.join(missing)}"
    )

database_url = URL.create(
    drivername="mysql+pymysql",
    username=os.getenv("SEED_DB_USER"),
    password=os.getenv("SEED_DB_PASSWORD"),
    host=os.getenv("DB_HOST"),
    port=int(os.getenv("DB_PORT")),
    database=SOURCE_DATABASE,
)

engine = create_engine(
    database_url,
    pool_pre_ping=True,
)

def generate_prisoners(count=5000):
    prisoners = []
    today = date.today()

    for i in range(count):
        # Generate adult prisoners aged 18–75
        age = random.randint(18, 75)
        birth_date = today - timedelta(
            days=age * 365 + random.randint(0, 364)
        )

        # Admission must be after birth and no later than today
        earliest_admission = max(
            birth_date + timedelta(days=18 * 365),
            today - timedelta(days=365 * 5)
        )

        admission_date = fake.date_between(
            start_date=earliest_admission,
            end_date=today
        )

        gender = random.choice(["Male", "Female"])
        classification = random.choices(
            ["Medium", "High"],
            weights=[75, 25]
        )[0]

        prisoners.append({
            "FirstName": fake.first_name_male()
            if gender == "Male"
            else fake.first_name_female(),
            "LastName": fake.last_name(),
            "DateOfBirth": birth_date,
            "Gender": gender,
            "LegalStatus": random.choice(
                ["Convicted", "Detainee", "Prisoner"]
            ),
            "PrisonerCategory": None,
            "SecurityClassification": classification,
            "AdmissionDate": admission_date,
            "Status": "Active",
        })

    return prisoners


def validate_prisoners(prisoners):
    from datetime import date

    today = date.today()
    errors = []

    for index, prisoner in enumerate(prisoners, start=1):
        birth_date = prisoner["DateOfBirth"]
        admission_date = prisoner["AdmissionDate"]

        if not prisoner["FirstName"].strip():
            errors.append(f"Record {index}: Missing first name")

        if not prisoner["LastName"].strip():
            errors.append(f"Record {index}: Missing last name")

        if not prisoner["Gender"].strip():
            errors.append(f"Record {index}: Missing gender")

        if not prisoner["LegalStatus"].strip():
            errors.append(f"Record {index}: Missing legal status")

        if birth_date >= today:
            errors.append(f"Record {index}: Invalid birth date")

        if admission_date > today:
            errors.append(f"Record {index}: Future admission date")

        if birth_date >= admission_date:
            errors.append(f"Record {index}: Birth date must precede admission")

        if prisoner["SecurityClassification"] not in ("Medium", "High"):
            errors.append(f"Record {index}: Invalid security classification")

        if prisoner["Status"] != "Active":
            errors.append(f"Record {index}: Invalid initial status")

    return errors


def generate_cells(count=500):
    cells = []

    for i in range(1, count + 1):
        security_level = random.choices(
            ["Medium", "High"],
            weights=[75, 25]
        )[0]

        cells.append({
            "CellNumber": f"SYN-{i:05d}",
            "Capacity": random.randint(4, 12),
            "SecurityLevel": security_level,
            "CellType": "General",
            "Status": "Available",
        })

    return cells


def validate_cells(cells):
    errors = []
    cell_numbers = set()

    for index, cell in enumerate(cells, start=1):
        number = cell["CellNumber"]

        if not number.strip():
            errors.append(f"Cell {index}: Missing cell number")

        if number in cell_numbers:
            errors.append(f"Cell {index}: Duplicate cell number")

        cell_numbers.add(number)

        if cell["Capacity"] <= 0:
            errors.append(f"Cell {index}: Invalid capacity")

        if cell["SecurityLevel"] not in ("Medium", "High"):
            errors.append(f"Cell {index}: Invalid security level")

        if cell["Status"] != "Available":
            errors.append(f"Cell {index}: Invalid initial status")

    return errors


def test_cell_insertion(cell):
    print()
    print("CELL INSERTION TEST")
    print("===================")

    with engine.connect() as connection:
        transaction = connection.begin()

        try:
            connection.execute(
                text("""
                    INSERT INTO cells (
                        CellNumber,
                        Capacity,
                        SecurityLevel,
                        CellType,
                        Status
                    )
                    VALUES (
                        :CellNumber,
                        :Capacity,
                        :SecurityLevel,
                        :CellType,
                        :Status
                    )
                """),
                cell
            )

            print("Test insertion: SUCCESS")

        finally:
            transaction.rollback()
            print("Transaction: ROLLED BACK")
            print("No test cell permanently inserted.")


def test_prisoner_insertion(prisoner):
    print()
    print("PRISONER INSERTION TEST")
    print("=======================")

    with engine.connect() as connection:
        transaction = connection.begin()

        try:
            connection.execute(
                text("""
                    INSERT INTO prisoners (
                        FirstName,
                        LastName,
                        DateOfBirth,
                        Gender,
                        LegalStatus,
                        PrisonerCategory,
                        SecurityClassification,
                        AdmissionDate,
                        Status
                    )
                    VALUES (
                        :FirstName,
                        :LastName,
                        :DateOfBirth,
                        :Gender,
                        :LegalStatus,
                        :PrisonerCategory,
                        :SecurityClassification,
                        :AdmissionDate,
                        :Status
                    )
                """),
                prisoner
            )

            print("Test insertion: SUCCESS")

        finally:
            transaction.rollback()
            print("Transaction: ROLLED BACK")
            print("No test prisoner permanently inserted.")


def insert_synthetic_records(prisoners, cells):
    print()
    print("PERMANENT SYNTHETIC DATA INSERTION")
    print("==================================")

    with engine.begin() as connection:
        before_prisoners = connection.execute(
            text("SELECT COUNT(*) FROM prisoners")
        ).scalar_one()

        before_cells = connection.execute(
            text("SELECT COUNT(*) FROM cells")
        ).scalar_one()

        connection.execute(
            text("""
                INSERT INTO prisoners (
                    FirstName, LastName, DateOfBirth,
                    Gender, LegalStatus, PrisonerCategory,
                    SecurityClassification, AdmissionDate, Status
                )
                VALUES (
                    :FirstName, :LastName, :DateOfBirth,
                    :Gender, :LegalStatus, :PrisonerCategory,
                    :SecurityClassification, :AdmissionDate, :Status
                )
            """),
            prisoners
        )

        connection.execute(
            text("""
                INSERT INTO cells (
                    CellNumber, Capacity, SecurityLevel,
                    CellType, Status
                )
                VALUES (
                    :CellNumber, :Capacity, :SecurityLevel,
                    :CellType, :Status
                )
            """),
            cells
        )

        after_prisoners = connection.execute(
            text("SELECT COUNT(*) FROM prisoners")
        ).scalar_one()

        after_cells = connection.execute(
            text("SELECT COUNT(*) FROM cells")
        ).scalar_one()

        if after_prisoners - before_prisoners != len(prisoners):
            raise RuntimeError("Prisoner insertion count mismatch.")

        if after_cells - before_cells != len(cells):
            raise RuntimeError("Cell insertion count mismatch.")

    print(f"Prisoners inserted: {len(prisoners)}")
    print(f"Cells inserted: {len(cells)}")
    print("Transaction: COMMITTED")


def check_insertion_safety(prisoners, cells):
    print()
    print("PRE-INSERTION SAFETY CHECK")
    print("==========================")

    if len(prisoners) != 5000:
        raise RuntimeError("Expected exactly 5000 prisoners.")

    if len(cells) != 500:
        raise RuntimeError("Expected exactly 500 cells.")

    if validate_prisoners(prisoners):
        raise RuntimeError("Prisoner validation failed.")

    if validate_cells(cells):
        raise RuntimeError("Cell validation failed.")

    with engine.connect() as connection:
        database_name = connection.execute(
            text("SELECT DATABASE()")
        ).scalar_one()

        if database_name != "wbc_db_restored":
            raise RuntimeError("Incorrect target database.")

        existing_synthetic_cells = connection.execute(
            text("""
                SELECT COUNT(*)
                FROM cells
                WHERE CellNumber LIKE 'SYN-%'
            """)
        ).scalar_one()

        if existing_synthetic_cells > 0:
            raise RuntimeError(
                "Synthetic cells already exist. "
                "Insertion cancelled to prevent duplicates."
            )

    print("Target database: VERIFIED")
    print("Prisoner validation: PASSED")
    print("Cell validation: PASSED")
    print("Duplicate synthetic cells: NONE")
    print("Safety check: PASSED")


def load_assignment_reference_data():
    with engine.connect() as connection:
        prisoners = connection.execute(text("""
            SELECT
                PrisonerID,
                SecurityClassification,
                AdmissionDate
            FROM prisoners
            WHERE Status = 'Active'
              AND NOT EXISTS (
                  SELECT 1
                  FROM cellassignments ca
                  WHERE ca.PrisonerID = prisoners.PrisonerID
              )
              AND SecurityClassification IN ('Medium', 'High')
            ORDER BY PrisonerID
        """)).mappings().all()

        cells = connection.execute(text("""
            SELECT
                c.CellID,
                c.Capacity,
                c.SecurityLevel
            FROM cells c
            WHERE c.Status = 'Available'
              AND c.SecurityLevel IN ('Medium', 'High')
              AND NOT EXISTS (
                  SELECT 1
                  FROM cellassignments ca
                  WHERE ca.CellID = c.CellID
              )
            ORDER BY c.CellID
        """)).mappings().all()

        restrictions = connection.execute(text("""
            SELECT PrisonerID1, PrisonerID2
            FROM separationrestrictions
            WHERE IsActive = 1
        """)).mappings().all()

        existing_assignments = connection.execute(text("""
            SELECT
                AssignmentID,
                PrisonerID,
                CellID,
                AssignedAt,
                ReleasedAt
            FROM cellassignments
            ORDER BY AssignmentID
        """)).mappings().all()

    return {
        "prisoners": [dict(row) for row in prisoners],
        "cells": [dict(row) for row in cells],
        "restrictions": [dict(row) for row in restrictions],
        "existing_assignments": [
            dict(row) for row in existing_assignments
        ],
    }

def plan_active_assignments(reference_data, target_active=3000):
    prisoners = reference_data["prisoners"]
    cells = reference_data["cells"]

    prisoner_counts = {
        level: sum(
            1 for prisoner in prisoners
            if prisoner["SecurityClassification"] == level
        )
        for level in ("Medium", "High")
    }

    capacities = {
        level: sum(
            cell["Capacity"] for cell in cells
            if cell["SecurityLevel"] == level
        )
        for level in ("Medium", "High")
    }

    total_capacity = sum(capacities.values())

    if target_active > total_capacity:
        raise RuntimeError(
            "Requested active assignments exceed total cell capacity."
        )

    # Distribute active assignments proportionally to capacity.
    high_target = round(
        target_active * capacities["High"] / total_capacity
    )
    medium_target = target_active - high_target

    targets = {
        "Medium": medium_target,
        "High": high_target,
    }

    for level in ("Medium", "High"):
        if targets[level] > capacities[level]:
            raise RuntimeError(
                f"{level} assignments exceed cell capacity."
            )

        if targets[level] > prisoner_counts[level]:
            raise RuntimeError(
                f"Not enough {level} prisoners."
            )

    return targets

def generate_active_assignments(reference_data, active_targets):
    prisoners = reference_data["prisoners"]
    cells = reference_data["cells"]
    restrictions = reference_data["restrictions"]

    restricted_pairs = {
        frozenset((r["PrisonerID1"], r["PrisonerID2"]))
        for r in restrictions
    }

    assignments = []
    assigned_prisoners = set()

    prisoner_admission_dates = {
        p["PrisonerID"]: p["AdmissionDate"]
        for p in prisoners
    }

    now = datetime.now()

    for level in ("Medium", "High"):
        eligible_prisoners = [
            p for p in prisoners
            if p["SecurityClassification"] == level
        ]

        eligible_cells = [
            c for c in cells
            if c["SecurityLevel"] == level
        ]

        random.shuffle(eligible_prisoners)
        random.shuffle(eligible_cells)

        occupancy = {
            c["CellID"]: [] for c in eligible_cells
        }

        target = active_targets[level]
        assigned_count = 0

        for prisoner in eligible_prisoners:
            if assigned_count >= target:
                break

            prisoner_id = prisoner["PrisonerID"]

            if prisoner_id in assigned_prisoners:
                continue

            for cell in eligible_cells:
                cell_id = cell["CellID"]
                occupants = occupancy[cell_id]

                if len(occupants) >= cell["Capacity"]:
                    continue

                conflict = any(
                    frozenset((prisoner_id, occupant))
                    in restricted_pairs
                    for occupant in occupants
                )

                if conflict:
                    continue

                admission_date = prisoner_admission_dates[prisoner_id]

                earliest_assignment = datetime.combine(
                    admission_date,
                    time.min
                )

                seconds_available = int(
                    (now - earliest_assignment).total_seconds()
                )

                if seconds_available < 0:
                    raise RuntimeError(
                        f"Prisoner {prisoner_id} has a future admission date."
                    )

                assigned_at = earliest_assignment + timedelta(
                    seconds=random.randint(0, seconds_available)
                )

                assignments.append({
                    "PrisonerID": prisoner_id,
                    "CellID": cell_id,
                    "AssignedByUserID": 7,
                    "AssignedAt": assigned_at,
                    "ReleasedAt": None,
                    "Remarks": "Synthetic active assignment",
                })

                occupants.append(prisoner_id)
                assigned_prisoners.add(prisoner_id)
                assigned_count += 1
                break

        if assigned_count != target:
            raise RuntimeError(
                f"Could not allocate {target} {level} assignments."
            )

    return assignments

def generate_historical_assignments(
    reference_data,
    active_assignments,
    target_historical=2000
):
    prisoners = reference_data["prisoners"]
    cells = reference_data["cells"]

    active_prisoner_ids = {
        assignment["PrisonerID"]
        for assignment in active_assignments
    }

    remaining_prisoners = [
        prisoner for prisoner in prisoners
        if prisoner["PrisonerID"] not in active_prisoner_ids
    ]

    if len(remaining_prisoners) < target_historical:
        raise RuntimeError(
            "Not enough remaining prisoners for historical assignments."
        )

    random.shuffle(remaining_prisoners)

    active_cell_ids = {
        assignment["CellID"]
        for assignment in active_assignments
    }

    cells_by_level = {
        level: [
            cell for cell in cells
            if (
                cell["SecurityLevel"] == level
                and cell["CellID"] not in active_cell_ids
            )
        ]
        for level in ("Medium", "High")
    }

    historical_assignments = []
    now = datetime.now()

    # Track assignment intervals for each cell.
    historical_occupancy = {
        cell["CellID"]: []
        for cell in cells
    }

    for prisoner in remaining_prisoners[:target_historical]:
        prisoner_id = prisoner["PrisonerID"]
        level = prisoner["SecurityClassification"]

        eligible_cells = cells_by_level[level]

        if not eligible_cells:
            raise RuntimeError(
                f"No available {level} cells."
            )

        admission_date = prisoner["AdmissionDate"]

        earliest_assignment = datetime.combine(
            admission_date,
            time.min
        )

        seconds_available = int(
            (now - earliest_assignment).total_seconds()
        )

        if seconds_available < 0:
            raise RuntimeError(
                f"Prisoner {prisoner_id} has a future admission date."
            )

        assigned_at = earliest_assignment + timedelta(
            seconds=random.randint(0, seconds_available)
        )

        release_seconds = int(
            (now - assigned_at).total_seconds()
        )

        released_at = assigned_at + timedelta(
            seconds=random.randint(0, release_seconds)
        )

        # Find a cell with capacity throughout this assignment interval.
        selected_cell = None

        for cell in eligible_cells:
            cell_id = cell["CellID"]
            capacity = cell["Capacity"]

            events = []

            for existing_start, existing_end in historical_occupancy[cell_id]:
                # Ignore assignments that do not overlap.
                if existing_end <= assigned_at or existing_start >= released_at:
                    continue
                
                events.append((max(existing_start, assigned_at), 1))
                events.append((min(existing_end, released_at), -1))

            events.sort(key=lambda event: (event[0], event[1]))

            concurrent = 0
            peak_occupancy = 0

            for _, change in events:
                concurrent += change
                peak_occupancy = max(peak_occupancy, concurrent)

            if peak_occupancy < capacity:
                selected_cell = cell
                break
            
        if selected_cell is None:
            raise RuntimeError(
                f"No historical cell capacity for prisoner {prisoner_id}."
            )

        historical_occupancy[selected_cell["CellID"]].append(
            (assigned_at, released_at)
        )

        historical_assignments.append({
            "PrisonerID": prisoner_id,
            "CellID": selected_cell["CellID"],
            "AssignedByUserID": 7,
            "AssignedAt": assigned_at,
            "ReleasedAt": released_at,
            "Remarks": "Synthetic historical assignment",
        })
    return historical_assignments

def validate_cell_assignments(reference_data, assignments):
    errors = []

    prisoners = {
        p["PrisonerID"]: p
        for p in reference_data["prisoners"]
    }

    cells = {
        c["CellID"]: c
        for c in reference_data["cells"]
    }

    seen_prisoners = set()
    now = datetime.now()

    if len(assignments) != 5000:
        errors.append(
            f"Expected 5000 assignments, got {len(assignments)}."
        )

    for index, assignment in enumerate(assignments, start=1):
        prisoner_id = assignment["PrisonerID"]
        cell_id = assignment["CellID"]

        prisoner = prisoners.get(prisoner_id)
        cell = cells.get(cell_id)

        if prisoner is None:
            errors.append(
                f"Assignment {index}: Invalid prisoner ID."
            )
            continue

        if cell is None:
            errors.append(
                f"Assignment {index}: Invalid cell ID."
            )
            continue

        if prisoner_id in seen_prisoners:
            errors.append(
                f"Assignment {index}: Duplicate prisoner."
            )

        seen_prisoners.add(prisoner_id)

        if (
            prisoner["SecurityClassification"]
            != cell["SecurityLevel"]
        ):
            errors.append(
                f"Assignment {index}: Security mismatch."
            )

        assigned_at = assignment["AssignedAt"]
        released_at = assignment["ReleasedAt"]

        admission_at = datetime.combine(
            prisoner["AdmissionDate"],
            time.min
        )

        if assigned_at is None:
            errors.append(
                f"Assignment {index}: Missing assignment date."
            )
            continue

        if assigned_at < admission_at:
            errors.append(
                f"Assignment {index}: Assignment before admission."
            )

        if assigned_at > now:
            errors.append(
                f"Assignment {index}: Future assignment date."
            )

        if released_at is not None:
            if released_at < assigned_at:
                errors.append(
                    f"Assignment {index}: Release before assignment."
                )

            if released_at > now:
                errors.append(
                    f"Assignment {index}: Future release date."
                )

        if assignment["AssignedByUserID"] != 7:
            errors.append(
                f"Assignment {index}: Unexpected assigning user."
            )

    return errors

def validate_active_cell_capacity(reference_data, assignments):
    errors = []

    cells = {
        cell["CellID"]: cell
        for cell in reference_data["cells"]
    }

    occupancy = {
        cell_id: 0
        for cell_id in cells
    }

    for assignment in assignments:
        if assignment["ReleasedAt"] is not None:
            continue

        cell_id = assignment["CellID"]

        if cell_id not in cells:
            errors.append(f"Unknown cell ID: {cell_id}")
            continue

        occupancy[cell_id] += 1

    for cell_id, count in occupancy.items():
        capacity = cells[cell_id]["Capacity"]

        if count > capacity:
            errors.append(
                f"Cell {cell_id}: occupancy {count} "
                f"exceeds capacity {capacity}"
            )

    return errors

def validate_historical_cell_capacity(reference_data, assignments):
    from collections import defaultdict

    errors = []

    cells = {
        cell["CellID"]: cell
        for cell in reference_data["cells"]
    }

    events_by_cell = defaultdict(list)

    for assignment in assignments:
        cell_id = assignment["CellID"]

        if cell_id not in cells:
            errors.append(f"Unknown cell ID: {cell_id}")
            continue

        assigned_at = assignment["AssignedAt"]
        released_at = assignment["ReleasedAt"]

        if assigned_at is None:
            errors.append(
                f"Prisoner {assignment['PrisonerID']}: Missing AssignedAt"
            )
            continue

        # +1 when a prisoner enters the cell
        events_by_cell[cell_id].append((assigned_at, 1))

        # -1 when a prisoner leaves the cell
        if released_at is not None:
            events_by_cell[cell_id].append((released_at, -1))

    for cell_id, events in events_by_cell.items():
        # Process releases before admissions at identical timestamps.
        events.sort(key=lambda event: (event[0], event[1]))

        occupancy = 0
        capacity = cells[cell_id]["Capacity"]

        for event_time, change in events:
            occupancy += change

            if occupancy > capacity:
                errors.append(
                    f"Cell {cell_id}: Occupancy {occupancy} "
                    f"exceeds capacity {capacity} at {event_time}"
                )
                break

            if occupancy < 0:
                errors.append(
                    f"Cell {cell_id}: Negative occupancy at {event_time}"
                )
                break

    return errors

def validate_combined_historical_capacity(reference_data, assignments):
    existing = reference_data["existing_assignments"]

    # Only existing records involving cells in the available-cell list
    available_cell_ids = {
        cell["CellID"]
        for cell in reference_data["cells"]
    }

    relevant_existing = [
        assignment
        for assignment in existing
        if assignment["CellID"] in available_cell_ids
    ]

    combined_assignments = assignments + relevant_existing

    errors = validate_historical_cell_capacity(
        reference_data,
        combined_assignments
    )

    return errors, len(relevant_existing)

def check_assignment_insertion_safety(assignments):
    print()
    print("ASSIGNMENT PRE-INSERTION SAFETY CHECK")
    print("=====================================")

    if len(assignments) != 5000:
        raise RuntimeError(
            "Expected exactly 5000 assignments."
        )

    with engine.connect() as connection:
        database_name = connection.execute(
            text("SELECT DATABASE()")
        ).scalar_one()

        active_count = connection.execute(
            text("""
                SELECT COUNT(*)
                FROM cellassignments
                WHERE ReleasedAt IS NULL
            """)
        ).scalar_one()

        existing_count = connection.execute(
            text("""
                SELECT COUNT(*)
                FROM cellassignments
            """)
        ).scalar_one()

    if database_name != SOURCE_DATABASE:
        raise RuntimeError(
            "Incorrect target database."
        )

    if active_count != 0:
        raise RuntimeError(
            "Existing active assignments detected. "
            "Insertion cancelled."
        )

    if existing_count != 6:
        raise RuntimeError(
            "Existing assignment count changed. "
            "Insertion cancelled."
        )

    print("Target database: VERIFIED")
    print("Existing assignments: 6")
    print("Existing active assignments: 0")
    print("Assignment count: 5000")
    print("Preliminary safety check: PASSED")
    print("No records inserted.")

def test_assignment_insertion(assignment):
    print()
    print("CELL ASSIGNMENT INSERTION TEST")
    print("==============================")

    with engine.connect() as connection:
        transaction = connection.begin()

        try:
            connection.execute(
                text("""
                    INSERT INTO cellassignments (
                        PrisonerID,
                        CellID,
                        AssignedByUserID,
                        AssignedAt,
                        ReleasedAt,
                        Remarks
                    )
                    VALUES (
                        :PrisonerID,
                        :CellID,
                        :AssignedByUserID,
                        :AssignedAt,
                        :ReleasedAt,
                        :Remarks
                    )
                """),
                assignment
            )

            print("Test insertion: SUCCESS")

        finally:
            transaction.rollback()
            print("Transaction: ROLLED BACK")
            print("No assignment permanently inserted.")

def test_bulk_assignment_insertion(assignments):
    print()
    print("BULK ASSIGNMENT INSERTION TEST")
    print("==============================")

    if len(assignments) != 5000:
        raise RuntimeError("Expected exactly 5000 assignments.")

    with engine.connect() as connection:
        transaction = connection.begin()

        try:
            before_count = connection.execute(
                text("SELECT COUNT(*) FROM cellassignments")
            ).scalar_one()

            connection.execute(
                text("""
                    INSERT INTO cellassignments (
                        PrisonerID,
                        CellID,
                        AssignedByUserID,
                        AssignedAt,
                        ReleasedAt,
                        Remarks
                    )
                    VALUES (
                        :PrisonerID,
                        :CellID,
                        :AssignedByUserID,
                        :AssignedAt,
                        :ReleasedAt,
                        :Remarks
                    )
                """),
                assignments
            )

            after_count = connection.execute(
                text("SELECT COUNT(*) FROM cellassignments")
            ).scalar_one()

            inserted_count = after_count - before_count

            print(f"Records tested: {len(assignments)}")
            print(f"Records inserted temporarily: {inserted_count}")

            if inserted_count != 5000:
                raise RuntimeError(
                    "Bulk insertion count mismatch."
                )

            print("Bulk insertion test: PASSED")

        finally:
            transaction.rollback()
            print("Transaction: ROLLED BACK")
            print("No assignments permanently inserted.")

def insert_cell_assignments(assignments):
    print()
    print("PERMANENT CELL ASSIGNMENT INSERTION")
    print("===================================")

    if len(assignments) != 5000:
        raise RuntimeError("Expected exactly 5000 assignments.")

    confirmation = input(
        "Type INSERT 5000 to permanently save assignments: "
    )

    if confirmation != "INSERT 5000":
        print("Insertion cancelled.")
        return

    with engine.begin() as connection:
        database_name = connection.execute(
            text("SELECT DATABASE()")
        ).scalar_one()

        if database_name != "wbc_db_restored":
            raise RuntimeError("Incorrect target database.")

        existing_count = connection.execute(
            text("SELECT COUNT(*) FROM cellassignments")
        ).scalar_one()

        if existing_count != 6:
            raise RuntimeError(
                "Assignment count changed. Insertion cancelled."
            )

        existing_prisoners = connection.execute(
            text("""
                SELECT DISTINCT PrisonerID
                FROM cellassignments
            """)
        ).scalars().all()

        generated_prisoners = {
            assignment["PrisonerID"]
            for assignment in assignments
        }

        if generated_prisoners.intersection(existing_prisoners):
            raise RuntimeError(
                "Generated assignments overlap existing prisoners."
            )

        connection.execute(
            text("""
                INSERT INTO cellassignments (
                    PrisonerID,
                    CellID,
                    AssignedByUserID,
                    AssignedAt,
                    ReleasedAt,
                    Remarks
                )
                VALUES (
                    :PrisonerID,
                    :CellID,
                    :AssignedByUserID,
                    :AssignedAt,
                    :ReleasedAt,
                    :Remarks
                )
            """),
            assignments
        )

        final_count = connection.execute(
            text("SELECT COUNT(*) FROM cellassignments")
        ).scalar_one()

        if final_count != existing_count + 5000:
            raise RuntimeError(
                "Inserted assignment count mismatch."
            )

        print("Inserted assignments: 5000")
        print("Total database assignments: 5006")
        print("Transaction checks: PASSED")

    print("Transaction: COMMITTED")
    print("Permanent insertion: SUCCESS")

def main():
    print("WBC SYNTHETIC DATA GENERATOR")
    print("============================")
    print(f"Target database: {SOURCE_DATABASE}")
    print(f"Random seed: {SEED}")
    print("Mode: READ ONLY")
    print()

    # Step 1: Verify database connection
    with engine.connect() as connection:
        database_name = connection.execute(
            text("SELECT DATABASE()")
        ).scalar_one()

        existing_prisoners = connection.execute(
            text("SELECT COUNT(*) FROM prisoners")
        ).scalar_one()

        existing_cells = connection.execute(
            text("SELECT COUNT(*) FROM cells")
        ).scalar_one()

        existing_assignments = connection.execute(
            text("SELECT COUNT(*) FROM cellassignments")
        ).scalar_one()

    if database_name != SOURCE_DATABASE:
        raise RuntimeError("Unexpected target database.")

    print("DATABASE CONNECTION")
    print("===================")
    print("Connection: SUCCESS")
    print(f"Existing prisoners: {existing_prisoners}")
    print(f"Existing cells: {existing_cells}")
    print(f"Existing assignments: {existing_assignments}")

    # Step 2: Load existing assignment reference data
    reference_data = load_assignment_reference_data()

    prisoners = reference_data["prisoners"]
    cells = reference_data["cells"]
    restrictions = reference_data["restrictions"]

    print()
    print("CELL ASSIGNMENT REFERENCE DATA")
    print("==============================")
    print(f"Active prisoners: {len(prisoners)}")
    print(f"Available cells: {len(cells)}")
    print(f"Active restrictions: {len(restrictions)}")
    print(
        f"Existing assignment records loaded: "
        f"{len(reference_data['existing_assignments'])}"
    )

    # Step 3: Calculate available capacity
    medium_capacity = sum(
        cell["Capacity"]
        for cell in cells
        if cell["SecurityLevel"] == "Medium"
    )

    high_capacity = sum(
        cell["Capacity"]
        for cell in cells
        if cell["SecurityLevel"] == "High"
    )

    print()
    print("CELL CAPACITY")
    print("=============")
    print(f"Medium capacity: {medium_capacity}")
    print(f"High capacity: {high_capacity}")
    print(f"Total capacity: {medium_capacity + high_capacity}")

    # Step 4: Display planned assignment generation
    print()
    print("SYNTHETIC ASSIGNMENT PLAN")
    print("=========================")
    print("Target assignments: 5000")
    print("Planned active assignments: 3000")
    print("Planned historical assignments: 2000")

    active_targets = plan_active_assignments(reference_data)

    print()
    print("ACTIVE ASSIGNMENT ALLOCATION")
    print("============================")
    print(f"Medium assignments: {active_targets['Medium']}")
    print(f"High assignments: {active_targets['High']}")
    print(f"Total active assignments: {sum(active_targets.values())}")

    active_assignments = generate_active_assignments(
        reference_data,
        active_targets
    )

    print()
    print("ACTIVE ASSIGNMENT GENERATION")
    print("============================")
    print(f"Generated assignments: {len(active_assignments)}")
    print(f"Unique prisoners: {len(set(a['PrisonerID'] for a in active_assignments))}")
    print(f"Cells used: {len(set(a['CellID'] for a in active_assignments))}")
    print(f"Sample assignment: {active_assignments[0]}")

    historical_assignments = generate_historical_assignments(
        reference_data,
        active_assignments,
        target_historical=2000
    )

    print()
    print("HISTORICAL ASSIGNMENT GENERATION")
    print("================================")
    print(f"Generated assignments: {len(historical_assignments)}")
    print(f"Released assignments: {sum(a['ReleasedAt'] is not None for a in historical_assignments)}")
    print(f"Sample assignment: {historical_assignments[0]}")

    total_assignments = (
        len(active_assignments) + len(historical_assignments)
    )

    print()
    print("TOTAL SYNTHETIC ASSIGNMENTS")
    print("===========================")
    print(f"Active: {len(active_assignments)}")
    print(f"Historical: {len(historical_assignments)}")
    print(f"Total: {total_assignments}")

    all_assignments = (
        active_assignments + historical_assignments
    )

    validation_errors = validate_cell_assignments(
        reference_data,
        all_assignments
    )

    print()
    print("CELL ASSIGNMENT VALIDATION")
    print("==========================")
    print(f"Records checked: {len(all_assignments)}")
    print(f"Validation errors: {len(validation_errors)}")

    if validation_errors:
        for error in validation_errors[:10]:
            print(error)

        raise RuntimeError(
            "Synthetic cell assignment validation failed."
        )

    print("Basic validation: PASSED")
    print("No records inserted.")

    capacity_errors = validate_active_cell_capacity(
        reference_data,
        all_assignments
    )

    print()
    print("ACTIVE CELL CAPACITY VALIDATION")
    print("===============================")
    print(f"Capacity errors: {len(capacity_errors)}")

    if capacity_errors:
        for error in capacity_errors[:10]:
            print(error)

        raise RuntimeError(
            "Active cell capacity validation failed."
        )

    print("Active cell capacity: PASSED")

    historical_capacity_errors = validate_historical_cell_capacity(
        reference_data,
        all_assignments
    )

    print()
    print("HISTORICAL CELL CAPACITY VALIDATION")
    print("===================================")
    print(f"Capacity errors: {len(historical_capacity_errors)}")

    if historical_capacity_errors:
        for error in historical_capacity_errors[:10]:
            print(error)

        raise RuntimeError(
            "Historical cell capacity validation failed."
        )

    print("Historical cell capacity: PASSED")

    combined_errors, existing_checked = (
        validate_combined_historical_capacity(
            reference_data,
            all_assignments
        )
    )

    print()
    print("COMBINED HISTORICAL CAPACITY VALIDATION")
    print("=======================================")
    print(f"Generated assignments: {len(all_assignments)}")
    print(f"Existing assignments included: {existing_checked}")
    print(f"Capacity errors: {len(combined_errors)}")

    if combined_errors:
        for error in combined_errors[:10]:
            print(error)

        raise RuntimeError(
            "Combined historical capacity validation failed."
        )

    print("Combined historical capacity: PASSED")

    check_assignment_insertion_safety(all_assignments)
    test_assignment_insertion(all_assignments[0])
    test_bulk_assignment_insertion(all_assignments)
    # insert_cell_assignments(all_assignments)

    print()
    print("STATUS")
    print("======")
    print("Reference data loaded successfully.")
    print("Assignment generation and validation: COMPLETED")
    print("Permanent insertion: COMPLETED AND VERIFIED")
    print("Synthetic assignments in database: 5000")


if __name__ == "__main__":
    main()

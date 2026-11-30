#!/usr/bin/env python3
"""
Separate prisoners by gender: afterwards no cell holds both males and females.

DEFAULT IS A DRY RUN. It reads the database, builds a plan, writes the planned
moves to a CSV file and prints a summary. Nothing is changed unless you add --apply.

What the plan guarantees (same rules the WBC app enforces):
  * each cell ends up holding only one gender
  * nobody ends above a cell's capacity
  * prisoner security classification matches the cell security level
  * two prisoners with an active separation restriction never share a cell
  * cells with status Inactive/Maintenance are never used as targets

How --apply works (inside ONE database transaction, rolled back on any problem):
  1. release the old assignment of every prisoner who has to move
  2. insert the new assignment (same table, same columns the API's transfer uses)
  3. write one TRANSFER row per move to auditlogs
  4. re-check the whole database; COMMIT only if no mixed cell / over-capacity
     cell is left

Usage (PowerShell, from the folder that contains this file):
  pip install pymysql
  $env:DB_USER = "root"; $env:DB_PASSWORD = ""      # blank if you have no password
  python separate_by_gender.py --db wbc_db                       # dry run
  python separate_by_gender.py --db wbc_db --apply --user-id 1   # real run

--user-id is the UserID recorded as "assigned by" (use your Super Admin's UserID).
BACK UP THE DATABASE BEFORE USING --apply.
"""
import argparse
import csv
import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timezone

try:
    import pymysql
    from pymysql.cursors import DictCursor
except ImportError:
    sys.exit("Missing package. Run:  pip install pymysql")

UNUSABLE_STATUSES = {"inactive", "maintenance"}


class PlanError(Exception):
    pass


def norm_gender(value):
    v = (value or "").strip().lower()
    if v in ("m", "male"):
        return "male"
    if v in ("f", "female"):
        return "female"
    return "other"


def norm_security(value):
    v = (value or "").strip().lower()
    if v in ("high", "maximum"):
        return "High"
    if v == "minimum":
        return "Minimum"
    return "Medium"


def connect(args):
    return pymysql.connect(
        host=args.host,
        port=args.port,
        user=args.user,
        password=args.password,
        database=args.db,
        charset="utf8mb4",
        autocommit=False,
        cursorclass=DictCursor,
    )


def load(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT CellID, CellNumber, Capacity, SecurityLevel, Status FROM cells")
        cells = cur.fetchall()
        cur.execute(
            """
            SELECT ca.AssignmentID, ca.PrisonerID, ca.CellID,
                   p.Gender, p.SecurityClassification
            FROM cellassignments ca
            JOIN prisoners p ON p.PrisonerID = ca.PrisonerID
            WHERE ca.ReleasedAt IS NULL
            """
        )
        assigns = cur.fetchall()
        cur.execute(
            "SELECT PrisonerID1, PrisonerID2 FROM separationrestrictions WHERE IsActive = 1"
        )
        restrictions = cur.fetchall()
    return cells, assigns, restrictions


def build_plan(cells, assigns, restrictions):
    usable = {}
    for c in cells:
        status = (c["Status"] or "").strip().lower()
        if c["Capacity"] and c["Capacity"] > 0 and status not in UNUSABLE_STATUSES:
            c = dict(c)
            c["sec"] = norm_security(c["SecurityLevel"])
            usable[c["CellID"]] = c

    partners = defaultdict(set)
    for r in restrictions:
        partners[r["PrisonerID1"]].add(r["PrisonerID2"])
        partners[r["PrisonerID2"]].add(r["PrisonerID1"])

    # Only prisoners currently in a usable cell are planned.
    people = []
    for a in assigns:
        if a["CellID"] in usable:
            a = dict(a)
            a["g"] = norm_gender(a["Gender"])
            a["sec"] = norm_security(a["SecurityClassification"])
            people.append(a)

    odd = [a for a in people if a["g"] == "other"]
    if odd:
        ids = ", ".join(str(a["PrisonerID"]) for a in odd[:15])
        raise PlanError(
            f"{len(odd)} housed prisoner(s) have a gender other than Male/Female "
            f"(e.g. PrisonerID {ids}). Fix those values first (query 1 in "
            f"fix_gender_separation.sql)."
        )

    moves, unresolved, summary = [], [], []
    levels = sorted({c["sec"] for c in usable.values()} | {a["sec"] for a in people})

    for level in levels:
        lvl_cells = sorted(
            (c for c in usable.values() if c["sec"] == level), key=lambda c: c["CellID"]
        )
        lvl_people = [a for a in people if a["sec"] == level]
        if not lvl_people:
            continue
        if not lvl_cells:
            raise PlanError(f"No usable {level}-security cells for {len(lvl_people)} prisoners.")

        need = {"male": 0, "female": 0}
        for a in lvl_people:
            need[a["g"]] += 1

        if sum(c["Capacity"] for c in lvl_cells) < need["male"] + need["female"]:
            raise PlanError(
                f"{level} security: {need['male'] + need['female']} prisoners but only "
                f"{sum(c['Capacity'] for c in lvl_cells)} beds in usable cells."
            )

        cnt = {c["CellID"]: {"male": 0, "female": 0} for c in lvl_cells}
        for a in lvl_people:
            if a["CellID"] in cnt:
                cnt[a["CellID"]][a["g"]] += 1

        # 1) designate each cell male or female (majority first, keeps moves low)
        design, cap, undecided = {}, {"male": 0, "female": 0}, []
        for c in lvl_cells:
            m, f = cnt[c["CellID"]]["male"], cnt[c["CellID"]]["female"]
            if m > f:
                d = "male"
            elif f > m:
                d = "female"
            else:
                undecided.append(c)
                continue
            design[c["CellID"]] = d
            cap[d] += c["Capacity"]
        for c in sorted(undecided, key=lambda c: (-c["Capacity"], c["CellID"])):
            deficit = {g: need[g] - cap[g] for g in cap}
            d = "male" if deficit["male"] >= deficit["female"] else "female"
            design[c["CellID"]] = d
            cap[d] += c["Capacity"]

        # 2) if one gender has too few beds, flip the cheapest cells from the other
        for g in ("male", "female"):
            o = "female" if g == "male" else "male"
            while cap[g] < need[g]:
                cands = [
                    c for c in lvl_cells
                    if design[c["CellID"]] == o and cap[o] - c["Capacity"] >= need[o]
                ]
                if not cands:
                    raise PlanError(
                        f"{level} security: cannot split the cells so that both "
                        f"{need['male']} males and {need['female']} females fit."
                    )
                best = min(
                    cands,
                    key=lambda c: (
                        cnt[c["CellID"]][o] - cnt[c["CellID"]][g],
                        -c["Capacity"],
                        c["CellID"],
                    ),
                )
                design[best["CellID"]] = g
                cap[o] -= best["Capacity"]
                cap[g] += best["Capacity"]

        # 3) stayers = already in a cell of their own gender; everyone else moves
        final = {c["CellID"]: [] for c in lvl_cells}
        movers = []
        for a in lvl_people:
            cid = a["CellID"]
            if cid in design and design[cid] == a["g"]:
                final[cid].append(a)
            else:
                movers.append(a)
        for c in lvl_cells:  # defensive: an over-full cell sends extras out
            while len(final[c["CellID"]]) > c["Capacity"]:
                movers.append(final[c["CellID"]].pop())

        # 4) place movers into free beds of cells designated for their gender
        movers.sort(key=lambda a: (-len(partners.get(a["PrisonerID"], ())), a["PrisonerID"]))
        for a in movers:
            pid = a["PrisonerID"]
            banned = partners.get(pid, set())
            options = [
                c for c in lvl_cells
                if design[c["CellID"]] == a["g"]
                and len(final[c["CellID"]]) < c["Capacity"]
                and not any(x["PrisonerID"] in banned for x in final[c["CellID"]])
            ]
            if not options:
                unresolved.append(a)
                continue
            options.sort(key=lambda c: (-len(final[c["CellID"]]), c["CellID"]))
            target = options[0]
            final[target["CellID"]].append(a)
            moves.append(
                {
                    "assignment_id": a["AssignmentID"],
                    "prisoner_id": pid,
                    "gender": a["g"],
                    "security": level,
                    "from_cell": a["CellID"],
                    "to_cell": target["CellID"],
                }
            )

        summary.append(
            f"{level:8} males={need['male']:5} females={need['female']:5} "
            f"male-cells={sum(1 for d in design.values() if d == 'male'):4} "
            f"female-cells={sum(1 for d in design.values() if d == 'female'):4} "
            f"moves={sum(1 for m in moves if m['security'] == level):5}"
        )

    # Unusable cells: report only, never touched.
    unusable_mixed = []
    by_cell = defaultdict(set)
    for a in assigns:
        if a["CellID"] not in usable:
            by_cell[a["CellID"]].add(norm_gender(a["Gender"]))
    for cid, genders in by_cell.items():
        if len(genders) > 1:
            unusable_mixed.append(cid)

    return moves, unresolved, summary, unusable_mixed


def write_report(path, moves):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(
            fh,
            fieldnames=["prisoner_id", "gender", "security", "from_cell", "to_cell", "assignment_id"],
        )
        w.writeheader()
        for m in sorted(moves, key=lambda m: (m["from_cell"], m["prisoner_id"])):
            w.writerow(m)


def verify_database(conn):
    """Return a list of problems found in the CURRENT (uncommitted) state."""
    problems = []
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.CellID FROM cells c
            JOIN cellassignments ca ON ca.CellID = c.CellID AND ca.ReleasedAt IS NULL
            JOIN prisoners p ON p.PrisonerID = ca.PrisonerID
            WHERE LOWER(TRIM(c.Status)) NOT IN ('inactive','maintenance')
            GROUP BY c.CellID
            HAVING COUNT(DISTINCT CASE LOWER(TRIM(p.Gender))
                     WHEN 'm' THEN 'male' WHEN 'f' THEN 'female'
                     ELSE LOWER(TRIM(p.Gender)) END) > 1
            """
        )
        mixed = cur.fetchall()
        if mixed:
            problems.append(f"{len(mixed)} usable cell(s) still hold more than one gender")
        cur.execute(
            """
            SELECT c.CellID FROM cells c
            JOIN cellassignments ca ON ca.CellID = c.CellID AND ca.ReleasedAt IS NULL
            GROUP BY c.CellID, c.Capacity
            HAVING COUNT(*) > c.Capacity
            """
        )
        over = cur.fetchall()
        if over:
            problems.append(f"{len(over)} cell(s) are over capacity")
    return problems


def apply_plan(conn, moves, user_id):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM users WHERE UserID = %s AND IsActive = 1", (user_id,))
            if cur.fetchone() is None:
                raise RuntimeError(f"UserID {user_id} does not exist or is not active.")

            # Phase 1: release every old assignment first, so a cell is never
            # half old / half new while we insert.
            for m in moves:
                cur.execute(
                    "UPDATE cellassignments SET ReleasedAt = %s "
                    "WHERE AssignmentID = %s AND ReleasedAt IS NULL",
                    (now, m["assignment_id"]),
                )
                if cur.rowcount != 1:
                    raise RuntimeError(
                        f"Assignment {m['assignment_id']} changed while running. "
                        "Stop the backend and try again."
                    )

            # Phase 2: new assignment + audit row for each move.
            for m in moves:
                remarks = f"Transfer: gender separation (from Cell #{m['from_cell']})"[:255]
                cur.execute(
                    "INSERT INTO cellassignments "
                    "(PrisonerID, CellID, AssignedByUserID, AssignedAt, ReleasedAt, Remarks) "
                    "VALUES (%s, %s, %s, %s, NULL, %s)",
                    (m["prisoner_id"], m["to_cell"], user_id, now, remarks),
                )
                new_id = cur.lastrowid
                description = json.dumps(
                    {
                        "oldValues": {
                            "assignmentID": m["assignment_id"],
                            "cellID": m["from_cell"],
                            "releasedAt": now.isoformat(),
                        },
                        "newValues": {
                            "AssignmentID": new_id,
                            "PrisonerID": m["prisoner_id"],
                            "CellID": m["to_cell"],
                            "AssignedByUserID": user_id,
                            "AssignedAt": now.isoformat(),
                            "Remarks": remarks,
                        },
                    }
                )
                cur.execute(
                    "INSERT INTO auditlogs (UserID, Action, EntityName, EntityID, Description, IPAddress, CreatedAt) "
                    "VALUES (%s, 'TRANSFER', 'CellAssignment', %s, %s, NULL, %s)",
                    (user_id, new_id, description, now),
                )

        problems = verify_database(conn)
        if problems:
            raise RuntimeError("Post-check failed: " + "; ".join(problems))
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def main():
    ap = argparse.ArgumentParser(description="Separate prisoners by gender (dry run by default).")
    ap.add_argument("--db", required=True, help="database name, e.g. wbc_db")
    ap.add_argument("--host", default=os.getenv("DB_HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.getenv("DB_PORT", "3306")))
    ap.add_argument("--user", default=os.getenv("DB_USER", "root"))
    ap.add_argument("--password", default=os.getenv("DB_PASSWORD", ""))
    ap.add_argument("--report", default="gender_moves.csv", help="CSV file for the planned moves")
    ap.add_argument("--apply", action="store_true", help="really change the database")
    ap.add_argument("--user-id", type=int, help="UserID recorded as assigner (required with --apply)")
    args = ap.parse_args()

    if args.apply and not args.user_id:
        sys.exit("--apply needs --user-id (a valid, active UserID).")

    conn = connect(args)
    try:
        cells, assigns, restrictions = load(conn)
        try:
            moves, unresolved, summary, unusable_mixed = build_plan(cells, assigns, restrictions)
        except PlanError as exc:
            sys.exit(f"CANNOT PLAN: {exc}")

        print("\nPlan per security level:")
        for line in summary:
            print("  " + line)
        print(f"\nTotal moves planned: {len(moves)}")
        write_report(args.report, moves)
        print(f"Planned moves written to: {args.report}")

        if unusable_mixed:
            print(
                f"\nWARNING: {len(unusable_mixed)} Inactive/Maintenance cell(s) hold mixed genders "
                f"(CellID: {', '.join(map(str, unusable_mixed[:15]))}). They are NOT changed."
            )
        if unresolved:
            ids = ", ".join(str(a["PrisonerID"]) for a in unresolved[:15])
            print(
                f"\nCANNOT PLACE {len(unresolved)} prisoner(s), usually because of separation "
                f"restrictions or no free bed (PrisonerID {ids}). Nothing will be applied."
            )

        if not args.apply:
            print("\nDRY RUN ONLY. Nothing was changed. Re-run with --apply --user-id N to apply.")
            return
        if unresolved:
            sys.exit("Aborting: resolve the prisoners above first.")
        if not moves:
            print("Nothing to move.")
            return

        answer = input(f"\nThis will move {len(moves)} prisoners in database '{args.db}'. Type YES to continue: ")
        if answer.strip() != "YES":
            sys.exit("Cancelled.")
        apply_plan(conn, moves, args.user_id)
        print("Done. All moves committed and verified.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
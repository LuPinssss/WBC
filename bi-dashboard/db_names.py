"""Single place for the database names used by the ETL and helper scripts.

Defaults match the current setup:
  SOURCE_DB_NAME     operational database   (default: wbc_db)
  WAREHOUSE_DB_NAME  data warehouse          (default: db_warehouse)

Override them in bi-dashboard/.env if your databases are named differently.
"""

import os
import re
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import text

load_dotenv(Path(__file__).with_name(".env"))

_IDENTIFIER = re.compile(r"^[A-Za-z0-9_]{1,64}$")


def _database_name(variable, default):
    value = (os.getenv(variable) or default).strip()
    # Names are put into SQL text, so only plain identifiers are accepted.
    if not _IDENTIFIER.match(value):
        raise RuntimeError(
            f"{variable}={value!r} is not a valid database name "
            "(letters, digits and underscores only)."
        )
    return value


SOURCE_DB = _database_name("SOURCE_DB_NAME", "wbc_db")
WAREHOUSE_DB = _database_name("WAREHOUSE_DB_NAME", "db_warehouse")


def sql(query):
    """Build a SQLAlchemy text() query, filling in {SRC} and {WH} database names."""
    return text(
        query
        .replace("{SRC}", f"`{SOURCE_DB}`")
        .replace("{WH}", f"`{WAREHOUSE_DB}`")
    )

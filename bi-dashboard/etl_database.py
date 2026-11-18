import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import URL, create_engine, text

env_path = Path(__file__).with_name(".env")
load_dotenv(env_path)

required_variables = [
    "ETL_DB_USER",
    "ETL_DB_PASSWORD",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
]

missing = [
    variable for variable in required_variables
    if not os.getenv(variable)
]

if missing:
    raise RuntimeError(
        f"Missing environment variables: {', '.join(missing)}"
    )

etl_database_url = URL.create(
    drivername="mysql+pymysql",
    username=os.getenv("ETL_DB_USER"),
    password=os.getenv("ETL_DB_PASSWORD"),
    host=os.getenv("DB_HOST"),
    port=int(os.getenv("DB_PORT")),
    database=os.getenv("DB_NAME"),
)

etl_engine = create_engine(
    etl_database_url,
    pool_pre_ping=True
)


def test_etl_connection():
    with etl_engine.connect() as connection:
        return connection.execute(text("SELECT 1")).scalar()

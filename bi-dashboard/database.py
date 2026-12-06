import os

from dotenv import load_dotenv
from sqlalchemy import create_engine, URL, text

load_dotenv()

database_url = URL.create(
    drivername="mysql+pymysql",
    username=os.getenv("DB_USER"),
    password=os.getenv("DB_PASSWORD"),
    host=os.getenv("DB_HOST", "127.0.0.1"),
    port=int(os.getenv("DB_PORT", "3306")),
    database=os.getenv("WAREHOUSE_DB_NAME", os.getenv("DB_NAME", "db_warehouse")),
)

engine = create_engine(
    database_url,
    pool_pre_ping=True
)


def test_connection():
    with engine.connect() as connection:
        result = connection.execute(text("SELECT 1"))
        return result.scalar()

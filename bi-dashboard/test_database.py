import os
from dotenv import load_dotenv
from sqlalchemy import URL, create_engine, text

load_dotenv()

test_database_url = URL.create(
    drivername="mysql+pymysql",
    username=os.getenv("TEST_DB_USER"),
    password=os.getenv("TEST_DB_PASSWORD"),
    host=os.getenv("DB_HOST", "127.0.0.1"),
    port=int(os.getenv("DB_PORT", "3306")),
    database="wbc_db_test",
)

test_engine = create_engine(
    test_database_url,
    pool_pre_ping=True,
)


def test_connection():
    with test_engine.connect() as connection:
        return connection.execute(
            text("SELECT DATABASE()")
        ).scalar()

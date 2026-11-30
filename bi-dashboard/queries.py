import pandas as pd
from sqlalchemy import text
from database import engine


def get_monthly_trends():
    query = text("""
        SELECT *
        FROM vw_monthlyassignmenttrends
        ORDER BY Year, Month
    """)

    with engine.connect() as connection:
        return pd.read_sql(query, connection)


def get_classification_distribution():
    query = text("""
        SELECT *
        FROM vw_assignmentbyclassification
    """)

    with engine.connect() as connection:
        return pd.read_sql(query, connection)


def get_cell_activity():
    query = text("""
        SELECT *
        FROM vw_cellassignmentactivity
        ORDER BY CellNumber
    """)

    with engine.connect() as connection:
        return pd.read_sql(query, connection)

from test_database import test_connection

try:
    database = test_connection()
    print(f"Connected successfully to: {database}")

except Exception as error:
    print("Test database connection failed.")
    print(error)
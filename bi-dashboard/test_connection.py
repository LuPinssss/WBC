from database import test_connection

try:
    result = test_connection()

    if result == 1:
        print("Successfully connected to the WBC Data Warehouse!")

except Exception as error:
    print("Database connection failed.")
    print(error)

from etl_database import test_etl_connection

try:
    result = test_etl_connection()

    if result == 1:
        print("Successfully connected using the WBC ETL account!")

except Exception as error:
    print("ETL database connection failed.")
    print(error)

from queries import (
    get_monthly_trends,
    get_classification_distribution,
    get_cell_activity
)

def display_result(title, dataframe):
    print(f"\n{'=' * 50}")
    print(title)
    print('=' * 50)

    if dataframe.empty:
        print("No records found.")
    else:
        print(dataframe.to_string(index=False))


try:
    monthly = get_monthly_trends()
    classification = get_classification_distribution()
    cells = get_cell_activity()

    display_result("MONTHLY ASSIGNMENT TRENDS", monthly)
    display_result("ASSIGNMENTS BY CLASSIFICATION", classification)
    display_result("CELL ACTIVITY AND OCCUPANCY", cells)

    print("\nAll warehouse queries executed successfully!")

except Exception as error:
    print("\nFailed to retrieve warehouse data.")
    print(error)

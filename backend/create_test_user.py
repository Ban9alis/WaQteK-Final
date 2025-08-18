import os
import sys
from pymongo import MongoClient
from passlib.context import CryptContext
from dotenv import load_dotenv
from pathlib import Path

# Load environment variables
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Initialize password hasher
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def create_test_user():
    # Connect to MongoDB
    mongo_url = os.getenv('MONGO_URL', 'mongodb://localhost:27017/')
    db_name = os.getenv('DB_NAME', 'waqtek_db')  # Updated to match .env file
    
    try:
        client = MongoClient(mongo_url)
        db = client[db_name]
        
        # Check if user already exists
        existing_user = db.users.find_one({"email": "admin@example.com"})
        if existing_user:
            print("Test user already exists!")
            return
        
        # Create test user
        user_data = {
            "email": "admin@example.com",
            "password_hash": pwd_context.hash("admin123"),
            "role": "admin",
            "is_active": True
        }
        
        # Insert user
        result = db.users.insert_one(user_data)
        print(f"Created test user with ID: {result.inserted_id}")
        print("Email: admin@example.com")
        print("Password: admin123")
        
    except Exception as e:
        print(f"Error creating test user: {e}")
        sys.exit(1)
    finally:
        client.close()

if __name__ == "__main__":
    create_test_user()

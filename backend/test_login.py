import asyncio
import sys
import os
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
from passlib.context import CryptContext

# Set up password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

async def test_login(email, password):
    # Load environment variables
    load_dotenv()
    
    # Get MongoDB connection details
    mongo_url = os.getenv("MONGO_URL", "mongodb://localhost:27017")
    db_name = os.getenv("DB_NAME", "waqtek_db")
    
    print(f"Testing login for: {email}")
    
    try:
        # Connect to MongoDB
        client = AsyncIOMotorClient(mongo_url)
        db = client[db_name]
        
        # Find user by email
        user = await db.users.find_one({"email": email})
        
        if not user:
            print(f"❌ User with email {email} not found")
            return
            
        print(f"✅ User found: {user['email']} (Role: {user.get('role')}, Active: {user.get('is_active', True)})")
        
        # Verify password
        password_match = pwd_context.verify(password, user["password_hash"])
        
        if password_match:
            print("✅ Password matches!")
            print("\nLogin should be successful with these credentials.")
        else:
            print("❌ Incorrect password")
            print("\nIf you're sure the password is correct, try resetting it.")
        
    except Exception as e:
        print(f"❌ Error: {e}")
    finally:
        client.close()

if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: python test_login.py <email> <password>")
        print("Example: python test_login.py admin@waqtek.com admin123")
        sys.exit(1)
        
    email = sys.argv[1]
    password = sys.argv[2]
    
    asyncio.run(test_login(email, password))

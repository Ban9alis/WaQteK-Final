import asyncio
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
import os

async def list_users():
    # Load environment variables
    load_dotenv()
    
    # Get MongoDB connection details
    mongo_url = os.getenv("MONGO_URL", "mongodb://localhost:27017")
    db_name = os.getenv("DB_NAME", "waqtek_db")
    
    print(f"Connecting to MongoDB at {mongo_url}...")
    
    try:
        # Connect to MongoDB
        client = AsyncIOMotorClient(mongo_url)
        
        # Check if the server is available
        await client.admin.command('ping')
        print("✅ Successfully connected to MongoDB")
        
        # Get the database
        db = client[db_name]
        
        # List all users
        print("\nUsers in the database:")
        async for user in db.users.find():
            print(f"- {user.get('email')} (Role: {user.get('role', 'N/A')}, Active: {user.get('is_active', True)})")
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
    finally:
        client.close()

if __name__ == "__main__":
    asyncio.run(list_users())

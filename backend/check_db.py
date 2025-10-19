import asyncio
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
import os

async def check_db():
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
        
        # List all collections
        collections = await db.list_collection_names()
        print(f"\nCollections in {db_name}:")
        for collection in collections:
            print(f"- {collection}")
            
        # List all users
        print("\nUsers in the database:")
        users = []
        async for user in db.users.find():
            users.append(user)
            print(f"- {user.get('email')} (Role: {user.get('role', 'N/A')}, Active: {user.get('is_active', True)})")
            
        if not users:
            print("No users found in the database.")
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
    finally:
        client.close()

if __name__ == "__main__":
    asyncio.run(check_db())

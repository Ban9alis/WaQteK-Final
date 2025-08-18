import asyncio
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
import os

async def test_db_connection():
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
        
        # Check if users collection exists
        if 'users' in collections:
            users_count = await db.users.count_documents({})
            print(f"\nTotal users: {users_count}")
            
            # List all users (without password hashes)
            if users_count > 0:
                print("\nUser emails:")
                async for user in db.users.find({}, {"email": 1, "role": 1, "is_active": 1}):
                    print(f"- {user.get('email')} (Role: {user.get('role')}, Active: {user.get('is_active', True)})")
        else:
            print("\n❌ 'users' collection does not exist")
        
    except Exception as e:
        print(f"❌ Error connecting to MongoDB: {e}")
    finally:
        client.close()

if __name__ == "__main__":
    asyncio.run(test_db_connection())

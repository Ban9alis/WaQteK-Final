import httpx
import asyncio
import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Configuration
BASE_URL = "http://localhost:8001"
TEST_EMAIL = "admin@waqtek.com"
TEST_PASSWORD = "admin123"

async def test_endpoints():
    async with httpx.AsyncClient() as client:
        # Test login
        print("Testing login...")
        login_response = await client.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": TEST_EMAIL, "password": TEST_PASSWORD}
        )
        
        if login_response.status_code != 200:
            print(f"❌ Login failed: {login_response.status_code} - {login_response.text}")
            return
            
        token = login_response.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        print("✅ Login successful")
        
        # Test get leave requests
        print("\nTesting get leave requests...")
        leave_requests_response = await client.get(
            f"{BASE_URL}/api/leave-requests",
            headers=headers
        )
        print(f"Status: {leave_requests_response.status_code}")
        print(f"Response: {leave_requests_response.text[:200]}...")
        
        # Test get my leave requests
        print("\nTesting get my leave requests...")
        my_leave_requests_response = await client.get(
            f"{BASE_URL}/api/leave-requests/my-requests",
            headers=headers
        )
        print(f"Status: {my_leave_requests_response.status_code}")
        print(f"Response: {my_leave_requests_response.text[:200]}...")
        
        # Test create leave request
        print("\nTesting create leave request...")
        create_response = await client.post(
            f"{BASE_URL}/api/leave-requests",
            json={
                "leave_type": "vacation",
                "start_date": "2025-08-20T00:00:00",
                "end_date": "2025-08-22T00:00:00",
                "reason": "Test leave request"
            },
            headers=headers
        )
        print(f"Status: {create_response.status_code}")
        print(f"Response: {create_response.text}")

if __name__ == "__main__":
    print(f"Testing endpoints against {BASE_URL}")
    asyncio.run(test_endpoints())
